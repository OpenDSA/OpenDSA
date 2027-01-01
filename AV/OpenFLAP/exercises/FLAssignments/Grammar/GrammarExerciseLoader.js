/* Load the shared grammar template without jQuery's synchronous _evalUrl path. */
(function () {
  "use strict";
  window.loadGrammarExercise = async function (host) {
    const status = document.createElement("p");
    status.setAttribute("role", "status");
    status.textContent = "Loading grammar exercise…";
    host.replaceChildren(status);
    try {
      const response = await fetch(new URL("GrammarExTemplate.html", location.href),
        {signal: AbortSignal.timeout(15000)});
      if (!response.ok) throw new Error("Template HTTP " + response.status);
      const template = document.createElement("template");
      template.innerHTML = await response.text();
      const scripts = Array.from(template.content.querySelectorAll("script[src]"));
      scripts.forEach(script => script.remove());
      const content = document.createElement("div");
      content.setAttribute("inert", "");
      content.append(template.content);
      host.append(content);
      // The controller must exist before grammarEditor registers its ready callback.
      // Each dependency finishes before the next is appended; the browser remains responsive.
      for (const original of scripts) {
        await new Promise((resolve, reject) => {
          const script = document.createElement("script");
          script.src = new URL(original.getAttribute("src"), location.href).href;
          const timeout = setTimeout(() => {
            script.remove();
            reject(new Error("Timed out loading " + original.getAttribute("src")));
          }, 15000);
          script.onload = () => { clearTimeout(timeout); resolve(); };
          script.onerror = () => {
            clearTimeout(timeout);
            reject(new Error("Unable to load " + original.getAttribute("src")));
          };
          document.head.append(script);
        });
      }
      content.removeAttribute("inert");
      status.remove();
    } catch (error) {
      host.replaceChildren(status);
      status.setAttribute("role", "alert");
      status.textContent = "Unable to load the grammar exercise. " + error.message + " ";
      const retry = document.createElement("button");
      retry.type = "button";
      retry.textContent = "Retry";
      // Reload starts with clean globals and prevents duplicate JSAV handlers.
      retry.onclick = () => location.reload();
      status.append(retry);
    }
  };
})();
