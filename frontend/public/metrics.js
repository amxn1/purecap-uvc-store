// The analytics document has a fixed URL and no forms or history transitions.
(() => {
  if (parent === window) return;
  let tag;
  window.dataLayer = [];
  function gtag() { window.dataLayer.push(arguments); }
  window.addEventListener("message", ({ origin, source, data }) => {
    if (origin !== location.origin || source !== parent || !data || !/^G-[A-Z0-9]{4,20}$/.test(data.id)) return;
    if (!["page_view", "sign_up", "begin_checkout", "purchase"].includes(data.event)) return;
    if (!tag) {
      tag = data.id;
      // Apply defaults before the script initializes its container. Otherwise
      // it can emit a page view for this iframe before processing config.
      const defaults = {
        send_page_view: false, allow_google_signals: false, allow_ad_personalization_signals: false,
        page_referrer: "", page_location: location.origin + "/", page_title: "PureCap",
      };
      gtag("set", defaults);
      gtag("js", new Date());
      gtag("config", tag, defaults);
      const script = document.createElement("script");
      script.src = "https://www.googletagmanager.com/gtag/js?id=" + tag;
      document.head.append(script);
    }
    if (data.id === tag) gtag("event", data.event, { ...data.params, send_to: tag });
  });
})();
