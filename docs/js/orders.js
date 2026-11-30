/* DawaVani — Demo Ordering & Pharmacy Deep Links (No scraping, no invented prices) */
(function (global) {
  function placeOrder(medicine) {
    const ja = medicine.jan_aushadhi;
    return {
      orderId: `DEMO-${Math.floor(1000 + Math.random() * 9000)}`,
      isDemo: true,
      medicineName: ja.generic_name,
      salt: medicine.salt_display,
      pricePack: ja.price_pack,
      packUnits: ja.pack_units,
      payment: "Cash on Delivery (Demo)",
      eta: "Tomorrow, 10 AM – 2 PM",
    };
  }

  function buildPharmacyLinks(medicine) {
    const q = encodeURIComponent(
      `${medicine.salt_display} ${medicine.ingredients.map((i) => i.strength).join(" ")}`
    );
    return [
      {
        label: "Jan Aushadhi Kendra",
        url: "https://janaushadhi.gov.in/KendraDetails.aspx",
      },
      {
        label: "1mg",
        url: `https://www.1mg.com/search/all?name=${q}`,
      },
      {
        label: "PharmEasy",
        url: `https://pharmeasy.in/search/all?name=${q}`,
      },
      {
        label: "Apollo",
        url: `https://www.apollopharmacy.in/search-medicines/${q}`,
      },
      {
        label: "Netmeds",
        url: `https://www.netmeds.com/catalogsearch/result/${q}/all`,
      },
    ];
  }

  function buildGoogleSearchLinks(medicine, city = "", stateName = "") {
    const medQuery = `${medicine.salt_display} ${medicine.reference_brand.name} buy online India price`;
    const loc = [city, stateName].filter(Boolean).join(", ") || "India";
    const kendraQuery = `Jan Aushadhi Kendra near ${loc}`;
    return [
      {
        label: "Google: Online Availability",
        url: `https://www.google.com/search?q=${encodeURIComponent(medQuery)}`,
      },
      {
        label: `Google Maps: Kendras in ${city || "India"}`,
        url: `https://www.google.com/maps/search/${encodeURIComponent(kendraQuery)}`,
      },
    ];
  }

  global.DawaOrders = {
    placeOrder,
    buildPharmacyLinks,
    buildGoogleSearchLinks,
  };
})(window);
