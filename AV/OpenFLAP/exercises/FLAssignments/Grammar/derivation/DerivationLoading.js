/* A visible, dependency-free loading/error state before deferred libraries run. */
(function () {
  "use strict";
  const panel = document.getElementById("exercise-loading");
  const message = panel.querySelector("p");
  const retry = panel.querySelector("button");
  const timeout = setTimeout(() => {
    message.textContent = "This exercise is taking longer than expected to load. You can wait or retry.";
    retry.hidden = false;
  }, 15000);
  retry.onclick = () => location.reload();
  window.DerivationLoading = {
    failed: false,
    fail(error) {
      this.failed = true;
      clearTimeout(timeout);
      panel.hidden = false;
      panel.setAttribute("role", "alert");
      message.textContent = "Unable to load the exercise. " + error + " Please retry.";
      retry.hidden = false;
      document.getElementById("container").setAttribute("inert", "");
    },
    complete() {
      clearTimeout(timeout);
      if (!this.failed) panel.hidden = true;
    }
  };
  window.addEventListener("error", function (event) {
    if (event.target instanceof HTMLScriptElement) {
      window.DerivationLoading.fail("A required script could not be loaded.");
    }
  }, true);
})();
