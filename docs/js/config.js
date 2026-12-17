var railwayURL = "https://carta-para-ti-production.up.railway.app";
var githubPages = window.location.hostname === "pedritoooperez7-blip.github.io";

window.CONFIG = {
  API_URL: githubPages ? railwayURL : "",
  SITE_URL: githubPages ? railwayURL : ""
};
