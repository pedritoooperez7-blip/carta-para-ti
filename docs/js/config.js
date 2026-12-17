var apiURL = "https://carta-para-ti-production.up.railway.app";
var siteURL = "https://carta-para-ti-web-production.up.railway.app";
var sameOriginAPI = window.location.hostname === new URL(apiURL).hostname;

window.CONFIG = {
  API_URL: sameOriginAPI ? "" : apiURL,
  SITE_URL: siteURL
};
