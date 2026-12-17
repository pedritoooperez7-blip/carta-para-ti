var railwayURL = "https://carta-para-ti-production.up.railway.app";
var sameOriginAPI = window.location.hostname === new URL(railwayURL).hostname;

window.CONFIG = {
  API_URL: sameOriginAPI ? "" : railwayURL,
  SITE_URL: railwayURL
};
