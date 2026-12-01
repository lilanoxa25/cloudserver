/* ==========================================================================
   CloudServer — интерактив страницы
   1. Цветовые темы
   2. Волна при нажатии
   3. Всплывающее окно
   4. Проверка запросов к серверу
   ========================================================================== */

(function () {
  "use strict";

  var root = document.documentElement;
  var ACCENTS = ["cyan", "violet", "emerald", "amber"];
  var ACCENT_NAMES = {
    cyan: "голубая",
    violet: "фиолетовая",
    emerald: "изумрудная",
    amber: "янтарная"
  };

  /* ------------------------------------------------------------------
     1. Цветовые темы
     ------------------------------------------------------------------ */

  function readStorage(key) {
    try {
      return window.localStorage.getItem(key);
    } catch (error) {
      return null;
    }
  }

  function writeStorage(key, value) {
    try {
      window.localStorage.setItem(key, value);
    } catch (error) {
      /* приватный режим браузера — просто не запоминаем выбор */
    }
  }

  var storedAccent = readStorage("cloudserver-accent");
  if (storedAccent && ACCENTS.indexOf(storedAccent) !== -1) {
    root.setAttribute("data-accent", storedAccent);
  }

  var themeToggle = document.querySelector(".theme-toggle");
  if (themeToggle) {
    themeToggle.addEventListener("click", function () {
      var current = root.getAttribute("data-accent") || "cyan";
      var index = ACCENTS.indexOf(current);
      var next = ACCENTS[(index + 1) % ACCENTS.length];

      root.setAttribute("data-accent", next);
      writeStorage("cloudserver-accent", next);

      themeToggle.setAttribute("title", "Тема: " + (ACCENT_NAMES[next] || next));
      themeToggle.setAttribute("aria-label", "Сменить цветовую тему. Сейчас " + (ACCENT_NAMES[next] || next));
    });
  }

  /* ------------------------------------------------------------------
     2. Волна при нажатии
     ------------------------------------------------------------------ */

  function showRipple(event) {
    var element = event.currentTarget;
    if (!element || element.disabled) {
      return;
    }

    var rect = element.getBoundingClientRect();
    var size = Math.max(rect.width, rect.height);
    var dot = document.createElement("span");

    dot.className = "ripple";
    dot.style.width = size + "px";
    dot.style.height = size + "px";
    dot.style.left = (event.clientX - rect.left - size / 2) + "px";
    dot.style.top = (event.clientY - rect.top - size / 2) + "px";

    element.appendChild(dot);
    window.setTimeout(function () {
      dot.remove();
    }, 620);
  }

  Array.prototype.forEach.call(
    document.querySelectorAll(".btn, .card, .theme-toggle"),
    function (element) {
      element.addEventListener("pointerdown", showRipple);
    }
  );

  /* ------------------------------------------------------------------
     3. Всплывающее окно
     ------------------------------------------------------------------ */

  var modal = document.getElementById("modal");
  var modalTitle = document.getElementById("modal-title");
  var modalBody = document.getElementById("modal-body");
  var lastFocused = null;

  function openModal(title, html) {
    if (!modal || !modalTitle || !modalBody) {
      return;
    }

    lastFocused = document.activeElement;
    modalTitle.textContent = title;
    modalBody.innerHTML = html;
    modal.hidden = false;
    document.body.classList.add("modal-open");

    var closeButton = modal.querySelector(".modal-close");
    if (closeButton) {
      closeButton.focus();
    }
  }

  function closeModal() {
    if (!modal || modal.hidden) {
      return;
    }

    modal.hidden = true;
    document.body.classList.remove("modal-open");

    if (lastFocused && typeof lastFocused.focus === "function") {
      lastFocused.focus();
    }
  }

  if (modal) {
    modal.addEventListener("click", function (event) {
      if (event.target.hasAttribute("data-close")) {
        closeModal();
      }
    });

    document.addEventListener("keydown", function (event) {
      if (event.key === "Escape") {
        closeModal();
      }
    });
  }

  /* Карточки технологий открывают окно с подробностями */

  function escapeHtml(value) {
    return String(value)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  Array.prototype.forEach.call(
    document.querySelectorAll(".card[data-title]"),
    function (card) {
      function openCard() {
        var title = card.getAttribute("data-title") || "";
        var body = card.getAttribute("data-body") || "";
        var command = card.getAttribute("data-cmd") || "";

        var html = "<p>" + escapeHtml(body) + "</p>";
        if (command) {
          html += "<pre>" + escapeHtml(command) + "</pre>";
        }

        openModal(title, html);
      }

      card.addEventListener("click", openCard);

      card.addEventListener("keydown", function (event) {
        if (event.key === "Enter" || event.key === " ") {
          event.preventDefault();
          openCard();
        }
      });
    }
  );

  /* ------------------------------------------------------------------
     4. Проверка запросов к серверу
     ------------------------------------------------------------------ */

  var output = document.querySelector(".tester-output");
  var requestButtons = document.querySelectorAll("[data-path]");
  var lastResponse = null;

  function byteLength(text) {
    if (window.TextEncoder) {
      return new TextEncoder().encode(text).length;
    }
    return text.length;
  }

  function formatBytes(bytes) {
    if (bytes < 1024) {
      return bytes + " Б";
    }
    return (bytes / 1024).toFixed(1).replace(".", ",") + " КБ";
  }

  function buildFullResponseHtml(response) {
    var headerLines = "";
    response.headers.forEach(function (pair) {
      headerLines += pair[0] + ": " + pair[1] + "\n";
    });

    return '<p class="modal-meta">Код ' + response.status +
      (response.statusText ? " " + escapeHtml(response.statusText) : "") +
      " · " + response.ms + " мс · " + formatBytes(byteLength(response.body)) +
      "</p><pre>" + escapeHtml(headerLines + "\n" + response.body) + "</pre>";
  }

  function renderResult(path, status, statusText, ms, headers, body) {
    if (!output) {
      return;
    }

    var ok = status >= 200 && status < 300;
    var rows = "";

    headers.forEach(function (pair) {
      rows += '<div class="res-line"><span class="res-key">' +
        escapeHtml(pair[0]) + '</span><span class="res-val">' +
        escapeHtml(pair[1]) + "</span></div>";
    });

    var preview = body.length > 420 ? body.slice(0, 420) + "…" : body;

    output.innerHTML =
      '<div class="res-head">' +
        '<span class="res-status ' + (ok ? "is-ok" : "is-bad") + '">' +
          escapeHtml(String(status) + (statusText ? " " + statusText : "")) +
        "</span>" +
        '<span class="res-time">' + ms + " мс · " +
          formatBytes(byteLength(body)) + "</span>" +
      "</div>" +
      '<div class="res-line"><span class="res-key">запрос</span>' +
        '<span class="res-val">GET ' + escapeHtml(path) + "</span></div>" +
      rows +
      '<pre class="res-body">' + escapeHtml(preview) + "</pre>" +
      '<button class="btn btn-ghost res-more" type="button">Показать ответ целиком</button>';

    lastResponse = {
      status: status,
      statusText: statusText,
      ms: ms,
      headers: headers,
      body: body
    };

    var moreButton = output.querySelector(".res-more");
    if (moreButton) {
      moreButton.addEventListener("click", function () {
        openModal("Ответ сервера · GET " + path, buildFullResponseHtml(lastResponse));
      });
    }
  }

  function sendRequest(path, button) {
    if (!output) {
      return;
    }

    if (button) {
      button.disabled = true;
    }

    output.innerHTML = '<div class="tester-empty">Отправляем GET ' +
      escapeHtml(path) + " …</div>";

    var started = window.performance && performance.now ? performance.now() : Date.now();
    var controller = window.AbortController ? new AbortController() : null;
    var timer = window.setTimeout(function () {
      if (controller) {
        controller.abort();
      }
    }, 10000);

    var options = { method: "GET", cache: "no-store" };
    if (controller) {
      options.signal = controller.signal;
    }

    fetch(path, options)
      .then(function (response) {
        return response.text().then(function (body) {
          var finished = window.performance && performance.now ? performance.now() : Date.now();
          var headers = [];

          response.headers.forEach(function (value, name) {
            headers.push([name, value]);
          });

          renderResult(
            path,
            response.status,
            response.statusText || "",
            Math.round(finished - started),
            headers,
            body
          );
        });
      })
      .catch(function (error) {
        var message = error && error.name === "AbortError"
          ? "Сервер не ответил за 10 секунд."
          : "Не удалось выполнить запрос: " +
            (error && error.message ? error.message : "неизвестная ошибка");

        output.innerHTML =
          '<div class="res-head"><span class="res-status is-bad">Ошибка</span></div>' +
          '<div class="tester-empty">' + escapeHtml(message) + "</div>";
      })
      .then(function () {
        window.clearTimeout(timer);
        if (button) {
          button.disabled = false;
        }
      });
  }

  Array.prototype.forEach.call(requestButtons, function (button) {
    button.addEventListener("click", function () {
      sendRequest(button.getAttribute("data-path"), button);
    });
  });

  /* Первый запрос выполняется сам, когда блок появляется на экране */

  if (output && "IntersectionObserver" in window) {
    var observer = new IntersectionObserver(function (entries) {
      entries.forEach(function (entry) {
        if (entry.isIntersecting) {
          observer.disconnect();
          sendRequest("/health", null);
        }
      });
    }, { threshold: 0.4 });

    observer.observe(output);
  }
})();
