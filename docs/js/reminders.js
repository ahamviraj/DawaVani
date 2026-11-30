/* DawaVani — Spoken Medicine Reminders + "Ho Gaya" Loop + Family Voice Note */
(function (global) {
  const STORAGE_KEY = "dawavani_reminders_v1";
  let reminders = [];
  let activeAlertId = null;
  let activeAlertItem = null;
  let activeOnTrigger = null;
  let repeatTimerId = null;
  let snoozeTimerId = null;
  let bgAudio = null;
  let familyAudioUrl = null;
  let mediaRecorder = null;

  function loadReminders() {
    try {
      reminders = JSON.parse(localStorage.getItem(STORAGE_KEY) || "[]");
    } catch {
      reminders = [];
    }
    return reminders;
  }

  function saveToStorage() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(reminders));
    } catch { /* ignore quota */ }
  }

  /**
   * Parse spoken Indian times like "subah 8 baje", "raat 9:30", "shaam 6 baje",
   * "8 am", "21:00", or "demo10s" / "5 second" for demo testing.
   */
  function parseReminderTime(raw) {
    const t = (raw || "").toLowerCase().trim();
    if (!t) return null;

    if (t === "demo10s" || /(\d+)\s*(sec|second|सेकंड)/.test(t)) {
      const m = t.match(/(\d+)/);
      const secs = m ? Math.min(60, Math.max(3, parseInt(m[1], 10))) : 5;
      return { type: "delay", delayMs: secs * 1000, display: `In ${secs}s (Demo)` };
    }

    if (/(\d+)\s*(min|minute|minutes|मिनट)/.test(t)) {
      const m = t.match(/(\d+)\s*(min|minute|minutes|मिनट)/);
      const mins = m ? Math.min(180, Math.max(1, parseInt(m[1], 10))) : 5;
      return { type: "delay", delayMs: mins * 60 * 1000, display: `In ${mins}m` };
    }

    const timeMatch = t.match(/(\d{1,2})(?::(\d{2}))?/);
    if (!timeMatch) {
      if (/(subah|morning|सुबह|सकाळ)/.test(t)) return parseReminderTime("08:00");
      if (/(dopahar|afternoon|दोपहर|दुपार)/.test(t)) return parseReminderTime("13:00");
      if (/(shaam|evening|शाम|संध्याकाळ)/.test(t)) return parseReminderTime("18:00");
      if (/(raat|night|रात|रात्री)/.test(t)) return parseReminderTime("21:00");
      return null;
    }

    let hour = parseInt(timeMatch[1], 10);
    const min = timeMatch[2] ? parseInt(timeMatch[2], 10) : 0;
    if (hour > 23 || min > 59) return null;

    const isEvening = /(raat|shaam|dopahar|pm|रात|शाम|दोपहर)/.test(t);
    const isMorning = /(subah|am|सुबह)/.test(t);

    if (isEvening && hour < 12) hour += 12;
    if (isMorning && hour === 12) hour = 0;

    const hh = String(hour).padStart(2, "0");
    const mm = String(min).padStart(2, "0");
    const now = new Date();
    const target = new Date();
    target.setHours(hour, min, 0, 0);
    if (target <= now) target.setDate(target.getDate() + 1);

    return {
      type: "clock",
      delayMs: target.getTime() - now.getTime(),
      display: `${hh}:${mm}`,
    };
  }

  function addReminder(medicineName, timeInput, langCode, onTrigger) {
    const parsed = parseReminderTime(timeInput);
    if (!parsed) return null;

    const id = `rem_${Date.now()}`;
    const item = {
      id,
      medicineName,
      timeDisplay: parsed.display,
      langCode,
      hasFamilyAudio: Boolean(familyAudioUrl),
    };
    reminders.push(item);
    saveToStorage();

    setTimeout(() => {
      triggerAlarm(item, onTrigger);
    }, parsed.delayMs);

    return item;
  }

  function startAlarmBgm() {
    stopAlarmBgm();
    try {
      bgAudio = new Audio("audio/alarm_bg.ogg");
      bgAudio.loop = true;
      bgAudio.volume = 0.22; // slight background music under the pre-recorded alarm voice
      bgAudio.play().catch(() => {});
    } catch { /* ignore */ }
  }

  function stopAlarmBgm() {
    if (bgAudio) {
      bgAudio.pause();
      bgAudio.currentTime = 0;
      bgAudio = null;
    }
  }

  function triggerAlarm(item, onTrigger) {
    activeAlertId = item.id;
    activeAlertItem = item;
    activeOnTrigger = onTrigger;
    onTrigger?.(item);
    startAlarmBgm();

    const speakReminder = () => {
      if (activeAlertId !== item.id) return;
      if (item.hasFamilyAudio && familyAudioUrl) {
        const audio = new Audio(familyAudioUrl);
        audio.play().catch(() => {});
      } else if (global.DawaSpeech) {
        const msg = item.langCode.startsWith("hi")
          ? `दवाई का समय हो गया है: ${item.medicineName}। लेने के बाद हो गया बोलें।`
          : `Time to take your medicine: ${item.medicineName}. Say done after taking it.`;
        global.DawaSpeech.speak(msg, item.langCode, "alarm", "medicine");
      }
    };

    speakReminder();
    if (repeatTimerId) clearInterval(repeatTimerId);
    // Repeat every 10 minutes until user acknowledges ("ho gaya")
    repeatTimerId = setInterval(speakReminder, 10 * 60 * 1000);
  }

  function deleteReminder(id) {
    loadReminders();
    reminders = reminders.filter((r) => r.id !== id);
    saveToStorage();
    return reminders;
  }

  function snoozeAlarm(minutes = 10) {
    const item = activeAlertItem;
    const onTrigger = activeOnTrigger;
    acknowledgeAlarm();
    if (!item) return false;
    if (snoozeTimerId) clearTimeout(snoozeTimerId);
    snoozeTimerId = setTimeout(() => {
      snoozeTimerId = null;
      triggerAlarm(item, onTrigger);
    }, Math.max(1, minutes) * 60 * 1000);
    return true;
  }

  function acknowledgeAlarm() {
    activeAlertId = null;
    activeAlertItem = null;
    activeOnTrigger = null;
    if (repeatTimerId) {
      clearInterval(repeatTimerId);
      repeatTimerId = null;
    }
    if (snoozeTimerId) {
      clearTimeout(snoozeTimerId);
      snoozeTimerId = null;
    }
    stopAlarmBgm();
    global.DawaSpeech?.stopSpeaking();
  }

  function toggleFamilyRecording(onStatus) {
    if (mediaRecorder && mediaRecorder.state === "recording") {
      mediaRecorder.stop();
      return;
    }
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      onStatus("Recording unsupported in this browser");
      return;
    }
    navigator.mediaDevices.getUserMedia({ audio: true })
      .then((stream) => {
        const chunks = [];
        mediaRecorder = new MediaRecorder(stream);
        mediaRecorder.ondataavailable = (e) => {
          if (e.data.size > 0) chunks.push(e.data);
        };
        mediaRecorder.onstop = () => {
          const blob = new Blob(chunks, { type: "audio/webm" });
          familyAudioUrl = URL.createObjectURL(blob);
          stream.getTracks().forEach((t) => t.stop());
          onStatus("Saved family voice note");
        };
        mediaRecorder.start();
        onStatus("● Recording... tap again to stop");
      })
      .catch(() => onStatus("Mic denied for recording"));
  }

  global.DawaReminders = {
    loadReminders,
    parseReminderTime,
    addReminder,
    deleteReminder,
    snoozeAlarm,
    acknowledgeAlarm,
    toggleFamilyRecording,
  };
})(window);
