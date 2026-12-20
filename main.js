
(function () {
  "use strict";

  var KN = window.KN || {};
  var logs = (KN.logs || []).slice().sort(function (a, b) {
    return (Date.parse(b.date) || 0) - (Date.parse(a.date) || 0);
  });
  var pad = function (n) { return String(n).padStart(2, "0"); };

  // Keep animated previews live on screen without decoding hidden videos.
  var previewNodes = new Set();
  var syncPreview = function (node) {
    var active = node.__inViewport && !document.hidden && !node.closest("[hidden]");
    if (node.__setViewportActive) node.__setViewportActive(active);
    else if (active) {
      if (node.__previewSrc) {
        node.src = node.__previewSrc;
        delete node.__previewSrc;
      }
      node.play().catch(function () {});
    }
    else node.pause();
  };
  var previewObserver = "IntersectionObserver" in window ? new IntersectionObserver(function (entries) {
    entries.forEach(function (entry) {
      if (!entry.target.isConnected) return;
      entry.target.__inViewport = entry.isIntersecting;
      syncPreview(entry.target);
    });
  }) : null;
  var watchPreview = function (node) {
    queueMicrotask(function () {
      previewNodes.forEach(function (old) {
        if (!old.isConnected) {
          if (previewObserver) previewObserver.unobserve(old);
          previewNodes.delete(old);
        }
      });
      if (!node.isConnected) return;
      node.__inViewport = !previewObserver;
      previewNodes.add(node);
      if (previewObserver) previewObserver.observe(node);
      else syncPreview(node);
    });
  };
  document.addEventListener("visibilitychange", function () {
    previewNodes.forEach(function (node) { if (node.isConnected) syncPreview(node); });
  });

  var artwork = KN.artwork || {};
  if (artwork.tabIcon) {
    document.querySelectorAll('link[rel="icon"]').forEach(function (icon) { icon.href = artwork.tabIcon; });
  }
  if (artwork.mainImage) {
    document.querySelectorAll('.v2-logo img').forEach(function (img) { img.src = artwork.mainImage; });
  }
  if (artwork.mainVideo) {
    document.querySelectorAll('.v2-logo img').forEach(function (img) {
      var video = document.createElement('video');
      video.autoplay = true;
      video.muted = true;
      video.loop = true;
      video.playsInline = true;
      video.setAttribute('aria-hidden', 'true');
      video.poster = img.src;
      video.__previewSrc = artwork.mainVideo;
      video.preload = "none";
      img.replaceWith(video);
      watchPreview(video);
    });
  }
  var syncNavigation = function () {
    var page = location.pathname.split('/').pop() || 'index.html';
    var target = page === 'about.html' && location.hash === '#contact' ? 'contact.html' : page;
    document.querySelectorAll('.v2-nav a').forEach(function (link) {
      if (link.getAttribute('href') === target) link.setAttribute('aria-current', 'page');
      else link.removeAttribute('aria-current');
    });
  };
  document.querySelectorAll(".v2-nav .js-discord").forEach(function (link) { link.href = KN.discord || "#"; });
  syncNavigation();
  window.addEventListener('hashchange', syncNavigation);
  window.addEventListener('pageshow', syncNavigation);

  var clockEl = document.getElementById("clock");
  if (clockEl) {
    var tick = function () {
      var d = new Date();
      clockEl.textContent = pad(d.getHours()) + ":" + pad(d.getMinutes()) + ":" + pad(d.getSeconds());
    };
    tick();
    setInterval(tick, 1000);
  }

  var sigEl = document.getElementById("sig-bars");
  if (sigEl) {
    var BARS = 4;
    var level = 3;
    var paint = function () {
      var s = "";
      for (var b = 0; b < BARS; b++) s += b < level ? "<b>▮</b>" : "<i>▯</i>";
      sigEl.innerHTML = s;
      sigEl.parentNode.classList.toggle("statusbar__sig--lost", level === 0);
    };
    paint();
    setInterval(function () {
      var r = Math.random();
      if (level === 0) level = 2;
      else if (r < 0.06) level = 0;
      else if (r < 0.5) level = Math.max(1, level - 1);
      else if (r < 0.95) level = Math.min(BARS, level + 1);
      paint();
    }, 900);
  }

  var counterEl = document.getElementById("visit-counter");
  if (counterEl) {
    try {
      var visits = parseInt(localStorage.getItem("kn-visits"), 10) || 0;
      var lastVisit = Number(localStorage.getItem("kn-last-visit"));
      var now = Date.now();
      var visitInterval = 24 * 60 * 60 * 1000;
      if (!lastVisit || !Number.isFinite(lastVisit) || now - lastVisit >= visitInterval) {
        visits += 1;
        localStorage.setItem("kn-visits", String(visits));
        localStorage.setItem("kn-last-visit", String(now));
      }
      counterEl.textContent = "Visits:: " + visits;
    } catch (e) {
      counterEl.textContent = "Visits:: ?";
    }
  }

  try {
    localStorage.removeItem("kn-subject");
    localStorage.removeItem("kn-subject-burned");
    sessionStorage.removeItem("kn-entered");
  } catch (e) {}

  document.querySelectorAll(".deck").forEach(function (nav) {
    var links = [].slice.call(nav.querySelectorAll("a"));
    links.forEach(function (a, i) {
      if (i === 0) return;
      var sep = document.createElement("span");
      sep.className = "deck__sep";
      sep.textContent = "──";
      sep.setAttribute("aria-hidden", "true");
      nav.insertBefore(sep, a);
    });
  });

  function initializePage(root, pageURL) {
  var pageElement = function (id) { return root.querySelector("#" + id); };
  var homeMonitor = pageElement("wb-media");
  var monitorReady = null;
  if (homeMonitor) {
    if (!customElements.get("model-viewer")) import("./vendor/model-viewer/model-viewer.min.js").catch(function () {});
    monitorReady = import("./monitor/monitor.js?v=laser-detail").then(function (module) {
      return module.getMonitor();
    });
    monitorReady.catch(function () {});
  }
  var DAY = 86400000;
  var daysSince = function (iso) {
    var now = new Date();
    var today = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate());
    return (today - Date.parse(iso + "T00:00:00Z")) / DAY;
  };
  var agoText = function (d) {
    if (d < 0) return "in " + (-d) + (d === -1 ? " day" : " days");
    return d + (d === 1 ? " day ago" : " days ago");
  };
  var MON = ["Jan","Feb","Mar","Apr","May","Jun","Jul","Aug","Sep","Oct","Nov","Dec"];
  var prettyDate = function (iso) {
    var p = iso.split("-");
    return "[" + p[2] + " " + MON[+p[1] - 1] + " " + p[0] + "]";
  };
  var el = function (tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  };
  var isPh = function (s) { return /^\s*\[/.test(s || ""); };
  var phify = function (node, text) {
    node.textContent = text;
    node.classList.toggle("ph", isPh(text));
    return node;
  };

  var srcOf = function (item) {
    return typeof item === "string" ? item : (item && item.src) || "";
  };
  var capOf = function (item) {
    return (item && typeof item === "object" && item.caption) || "";
  };
  var kindOf = function (src) {
    if (/(?:youtube\.com|youtu\.be)/i.test(src)) return "youtube";
    if (/\.(mp4|webm|mov|m4v)(\?|#|$)/i.test(src)) return "video";
    if (/\.(mp3|wav|ogg|oga|m4a|aac|flac)(\?|#|$)/i.test(src)) return "audio";
    return "image";
  };
  var ytId = function (src) {
    var m = String(src).match(/(?:v=|youtu\.be\/|embed\/|shorts\/)([A-Za-z0-9_\-]{6,})/);
    return m ? m[1] : "";
  };
  var clock = function (s) {
    return isFinite(s) ? Math.floor(s / 60) + ":" + pad(Math.floor(s % 60)) : "0:00";
  };

  var buildAudio = function (src, cap) {
    var wrap = el("div", "aud");
    var audio = document.createElement("audio");
    audio.src = src;
    audio.preload = "metadata";
    var btn = el("button", "aud__btn", "▶");
    btn.type = "button";
    btn.setAttribute("aria-label", "play");
    var mid = el("div", "aud__mid");
    var name = el("div", "aud__name", cap || src.split("/").pop());
    var bar = el("div", "aud__bar");
    var fill = el("div", "aud__fill");
    bar.appendChild(fill);
    mid.appendChild(name);
    mid.appendChild(bar);
    var time = el("span", "aud__time", "0:00 / 0:00");
    var sync = function () {
      var d = audio.duration || 0;
      fill.style.width = d ? (audio.currentTime / d * 100) + "%" : "0%";
      time.textContent = clock(audio.currentTime) + " / " + clock(d);
    };
    btn.addEventListener("click", function () {
      if (audio.paused) audio.play(); else audio.pause();
    });
    audio.addEventListener("play", function () {
      btn.textContent = "❚❚"; btn.setAttribute("aria-label", "pause");
    });
    var stopped = function () {
      btn.textContent = "▶"; btn.setAttribute("aria-label", "play");
    };
    audio.addEventListener("pause", stopped);
    audio.addEventListener("ended", stopped);
    audio.addEventListener("timeupdate", sync);
    audio.addEventListener("loadedmetadata", sync);
    var seek = function (e) {
      var r = bar.getBoundingClientRect();
      if (audio.duration) {
        audio.currentTime = Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)) * audio.duration;
      }
    };
    bar.addEventListener("click", seek);
    wrap.appendChild(btn);
    wrap.appendChild(mid);
    wrap.appendChild(time);
    wrap.appendChild(audio);
    return wrap;
  };

  var offline = location.protocol === "file:";
  var started = {};

  var ytFrame = function (id, cap, autoplay) {
    var f = document.createElement("iframe");
    f.src = "https://www.youtube-nocookie.com/embed/" + id +
            "?rel=0&playsinline=1" + (autoplay ? "&autoplay=1" : "");
    f.title = cap || "video";
    f.allow = "accelerometer; autoplay; clipboard-write; encrypted-media; picture-in-picture";
    f.allowFullscreen = true;
    f.referrerPolicy = "strict-origin-when-cross-origin";
    f.setAttribute("frameborder", "0");
    return f;
  };

  var buildYouTube = function (src, cap, showThumbnail) {
    var id = ytId(src);
    var box = el("div", "ytbox");
    var wrap = el("div", "yt");
    box.appendChild(wrap);

    if (started[id] && !offline) {
      wrap.appendChild(ytFrame(id, cap, false));
      return box;
    }

    var btn = el("button", "yt__play");
    btn.type = "button";
    btn.setAttribute("aria-label", cap ? "Play " + cap : "Play this YouTube video");
    if (showThumbnail) {
      btn.classList.add("yt__play--thumbnail");
      var poster = document.createElement("img");
      poster.alt = "";
      poster.src = "https://i.ytimg.com/vi/" + id + "/hqdefault.jpg";
      poster.addEventListener("error", function () { poster.remove(); }, { once: true });
      btn.appendChild(poster);
    }
    btn.appendChild(el("span", "yt__tri", "▶"));
    if (!showThumbnail) btn.appendChild(el("span", "yt__lbl", cap || "play video"));
    btn.addEventListener("click", function (ev) {

      ev.stopPropagation();
      if (offline) {
        window.open("https://www.youtube.com/watch?v=" + id, "_blank", "noopener");
        return;
      }
      started[id] = true;
      wrap.innerHTML = "";
      wrap.appendChild(ytFrame(id, cap, true));
    });
    wrap.appendChild(btn);
    return box;
  };

  var buildOne = function (item, alt) {
    var src = srcOf(item), cap = capOf(item), k = kindOf(src);
    var node;
    if (k === "youtube") return buildYouTube(src, cap);
    if (k === "audio") return buildAudio(src, cap);
    if (k === "video") {
      node = document.createElement("video");
      var animated = !!(item && item.autoplay);
      if (animated) node.__previewSrc = src;
      else node.src = src;
      node.controls = !animated;
      node.playsInline = true;
      node.muted = animated;
      node.autoplay = animated;
      node.loop = animated;
      node.preload = animated ? "auto" : "metadata";
      if (animated) watchPreview(node);
    } else {
      node = document.createElement("img");
      node.src = src;
      node.alt = cap || alt || "";
      node.loading = "lazy";
      node.decoding = "async";
      if (item.width && item.height) {
        node.width = item.width;
        node.height = item.height;
      }
    }
    if (Number.isFinite(item.monitorZoom)) node.dataset.monitorZoom = String(item.monitorZoom);
    if (item.preserveFineDetail) node.dataset.preserveFineDetail = "true";
    if (!cap) return node;
    var box = el("div", "gal__wrap");
    box.appendChild(node);
    box.appendChild(el("p", "gal__cap", cap));
    return box;
  };

  var maxed = null;

  var unmaximise = function () {
    if (!maxed) return;
    maxed.classList.remove("is-max");
    document.body.style.overflow = "";
    var btn = maxed.querySelector(".gal__expand");
    if (btn) { btn.textContent = "⤢"; btn.title = "expand"; }
    maxed = null;
  };

  var maximise = function (gal) {
    if (maxed === gal) { unmaximise(); return; }
    unmaximise();
    maxed = gal;
    gal.classList.add("is-max");
    document.body.style.overflow = "hidden";
    var btn = gal.querySelector(".gal__expand");
    if (btn) { btn.textContent = "✕"; btn.title = "close"; }
  };

  document.addEventListener("keydown", function (e) {
    if (root.hidden || !root.isConnected || !maxed) return;
    if (e.key === "Escape") unmaximise();
    else if (e.key === "ArrowLeft") maxed.__prev && maxed.__prev();
    else if (e.key === "ArrowRight") maxed.__next && maxed.__next();
    else return;
    e.preventDefault();
    e.stopPropagation();
  }, true);

  var idle = function (fn) {
    if (window.requestIdleCallback) requestIdleCallback(fn, { timeout: 2500 });
    else setTimeout(fn, 900);
  };

  var whenVisible = function (node, run) {
    if (!("IntersectionObserver" in window)) { run(); return; }
    var io = new IntersectionObserver(function (entries) {
      if (entries[0].isIntersecting) { io.disconnect(); run(); }
    }, { rootMargin: "300px" });
    io.observe(node);
  };

  var mediaInto = function (holder, media, alt) {
    var request = (holder.__mediaRequest || 0) + 1;
    holder.__mediaRequest = request;

    var items = (Array.isArray(media) ? media : [media]).filter(function (m) {
      return srcOf(m);
    });
    if (!items.length) return;
    var render = function () {
      if (holder.__mediaRequest === request) buildGallery(holder, items, alt);
    };
    if (holder === homeMonitor || holder.__monitor) render();
    else whenVisible(holder, render);
  };

  var buildGallery = function (holder, items, alt) {
    var many = items.length > 1;
    var monitor = holder.__monitor || null;
    var existingGallery = monitor && holder.querySelector(".gal");
    var gal = existingGallery || el("div", "gal");
    var stage = existingGallery ? gal.querySelector(".gal__stage") : el("div", "gal__stage");
    if (existingGallery) {
      Array.from(gal.children).forEach(function (child) { if (child !== stage) child.remove(); });
    } else holder.replaceChildren();
    var releaseGame = (KN.games || []).find(function (game) {
      return (game.media || []).some(function (media) {
        return items.some(function (item) { return srcOf(item) === srcOf(media); });
      });
    });
    var releaseStamp = null;
    var gameTitleStamp = holder.id === "wb-media" && alt
      ? el(releaseGame ? "a" : "span", "gal__release gal__game-title", alt.toUpperCase()) : null;
    if (gameTitleStamp && releaseGame) {
      gameTitleStamp.href = gameDetailsUrl(releaseGame);
      gameTitleStamp.setAttribute("aria-label", "About " + alt + " and controls");
    }
    if (releaseGame && releaseGame.mediaBanner) {
      releaseStamp = el("span", "gal__release", releaseGame.mediaBanner);
    } else if (releaseGame && releaseGame.releaseDate) {
      var parts = releaseGame.releaseDate.split("-");
      releaseStamp = el("time", "gal__release", parts[2] + "//" + parts[1] + "//" + parts[0]);
      releaseStamp.setAttribute("datetime", releaseGame.releaseDate);
      releaseStamp.setAttribute("aria-label", "Release date: " + releaseGame.releaseDate);
    }
    var at = 0;
    var thumbs = [];
    var currentMedia = null;

    var expand = el("button", "gal__expand", "⤢");
    expand.type = "button";
    expand.title = "expand";
    expand.setAttribute("aria-label", "expand");
    expand.addEventListener("click", function (e) {
      e.stopPropagation();
      maximise(gal);
    });

    var prev = el("button", "gal__arrow gal__arrow--prev", "‹");
    var next = el("button", "gal__arrow gal__arrow--next", "›");
    [prev, next].forEach(function (b) { b.type = "button"; });
    prev.setAttribute("aria-label", "previous");
    next.setAttribute("aria-label", "next");
    var count = el("span", "gal__count");

    var show = function (i) {
      var direction = Math.sign(i - at);
      at = (i + items.length) % items.length;
      stage.querySelectorAll("audio, video").forEach(function (player) { player.pause(); });
      Array.from(stage.children).forEach(function (child) {
        if (!child.matches(".monitor-view, .monitor-screen")) child.remove();
      });
      stage.dataset.kind = kindOf(srcOf(items[at]));
      var node = buildOne(items[at], alt);
      if (node.tagName === "IMG") node.loading = "eager";
      stage.appendChild(node);
      currentMedia = node;

      var img = node.tagName === "IMG" ? node : node.querySelector && node.querySelector("img");
      if (img) {
        img.classList.add("is-zoomable");
        img.addEventListener("click", function () { maximise(gal); });

        var tb = thumbs[at];
        if (tb && !tb.style.backgroundImage) {
          tb.style.backgroundImage = 'url("' + srcOf(items[at]).replace(/"/g, "%22") + '")';
          tb.textContent = "";
        }
      }
      if (gameTitleStamp) stage.appendChild(gameTitleStamp);
      if (releaseStamp && (gameTitleStamp || stage.dataset.kind !== "youtube")) stage.appendChild(releaseStamp);
      stage.appendChild(expand);
      if (many) {
        stage.appendChild(prev);
        stage.appendChild(next);
        stage.appendChild(count);
        count.textContent = (at + 1) + " / " + items.length;
      }
      thumbs.forEach(function (t, j) {
        t.classList.toggle("is-on", at === j);
        t.setAttribute("aria-pressed", String(at === j));
      });
      if (monitor) monitor.display(stage, currentMedia, at, gal, direction);
    };

    prev.addEventListener("click", function (e) { e.stopPropagation(); show(at - 1); });
    next.addEventListener("click", function (e) { e.stopPropagation(); show(at + 1); });

    gal.__prev = function () { show(at - 1); };
    gal.__next = function () { show(at + 1); };
    gal.__openGame = gameTitleStamp && releaseGame
      ? function () { navigate(gameTitleStamp.href); } : null;

    gal.onclick = function (e) {
      if (e.target === gal && gal.classList.contains("is-max")) unmaximise();
    };

    if (!existingGallery) gal.appendChild(stage);

    if (many) {
      var strip = el("div", "gal__strip");
      items.forEach(function (item, i) {
        var src = srcOf(item), k = kindOf(src);
        var t = el("button", "gal__thumb gal__thumb--" + k);
        t.type = "button";
        t.title = capOf(item) || src.split("/").pop();
        t.setAttribute("aria-label", "Show media " + (i + 1) + ": " + t.title);
        if (k === "image") {
          if (i === 0) {
            t.style.backgroundImage = 'url("' + src.replace(/"/g, "%22") + '")';
          } else {
            t.textContent = String(i + 1);
            idle(function () {
              t.style.backgroundImage = 'url("' + src.replace(/"/g, "%22") + '")';
              t.textContent = "";
            });
          }
        } else if (k === "video" && item.autoplay && holder.id !== "wb-media") {
          var preview = document.createElement("video");
          preview.muted = true;
          preview.autoplay = true;
          preview.loop = true;
          preview.playsInline = true;
          preview.controls = false;
          preview.preload = "auto";
          preview.setAttribute("aria-hidden", "true");
          preview.__previewSrc = item.thumbnail || src;
          t.appendChild(preview);
          watchPreview(preview);
        } else {
          t.textContent = k === "audio" ? "♪" : "▶";
        }
        t.addEventListener("click", function () { show(i); });
        thumbs.push(t);
        strip.appendChild(t);
      });
      gal.appendChild(strip);
    }

    if (!existingGallery) holder.appendChild(gal);
    show(0);
    if (holder.id === "wb-media" && !monitor) {
      monitorReady.then(function (view) {
        if (!view || !gal.isConnected) return;
        monitor = holder.__monitor = view;
        monitor.display(stage, currentMedia, at, gal);
      }).catch(function (error) {
        holder.classList.add("monitor-fallback");
        console.warn("Monitor unavailable; using the media gallery.", error);
      });
    }
  };
  var logRow = function (entry) {
    var li = el("li", "log__row");
    var t = el("time", "log__date", prettyDate(entry.date));
    t.setAttribute("datetime", entry.date);
    li.appendChild(t);
    li.appendChild(el("span", "tag tag--" + (entry.tag || "misc"), entry.tag || "misc"));
    var a = el("a", "log__link");
    phify(a, entry.title);
    a.href = entry.url || "log.html";
    li.appendChild(a);
    li.appendChild(el("span", "log__ago", agoText(daysSince(entry.date))));
    return li;
  };

  root.querySelectorAll(".js-tagline").forEach(function (n) { phify(n, KN.tagline || ""); });
  root.querySelectorAll(".js-discord").forEach(function (n) { n.href = KN.discord || "#"; });

  [["js-twitter", KN.twitter], ["js-youtube", KN.youtube]].forEach(function (pair) {
    root.querySelectorAll("." + pair[0]).forEach(function (n) {
      var url = (pair[1] || "").trim();
      if (!url || url === "#") {

        var sep = n.previousElementSibling;
        if (sep && sep.classList.contains("deck__sep")) sep.remove();
        n.remove();
        return;
      }
      n.href = url;
    });
  });

  root.querySelectorAll(".js-mail").forEach(function (n) {
    var address = (KN.mail || "").replace(/^mailto:/i, "").trim();
    n.textContent = address;
    n.href = "mailto:" + address;
  });

  var lastTx = pageElement("last-tx");
  if (lastTx && logs.length) {
    lastTx.textContent = agoText(daysSince(logs[0].date));
  }

  var homeLog = pageElement("home-log");
  if (homeLog) {
    logs.slice(0, 5).forEach(function (e) { homeLog.appendChild(logRow(e)); });
  }

  var musicLibrary = pageElement("music-library");
  var musicPlayer = pageElement("music-player");
  if (musicLibrary && musicPlayer && Array.isArray(KN.music)) {
    var musicCards = [];
    var activeMusicAudio;
    var cleanName = function (value) { return String(value || "").replace(/^\s*\[\s*|\s*\]\s*$/g, "").trim(); };
    var musicItems = orderedGames(KN.music.map(function (item) {
      var game = (KN.games || []).find(function (game) {
        return cleanName(game.title).toLowerCase() === cleanName(item.game).toLowerCase();
      });
      return Object.assign({}, item, {
        released: game ? game.released !== false : item.released === true,
        releaseDate: game ? game.releaseDate : item.releaseDate
      });
    })).map(function (entry) { return entry.game; });
    var selectMusic = function (item, index) {
      if (activeMusicAudio) activeMusicAudio.pause();
      musicCards.forEach(function (card, i) {
        card.setAttribute("aria-pressed", String(i === index));
        if (card.__model) card.__model.__setSelected(i === index);
      });
      musicPlayer.replaceChildren();
      var title = item.title || cleanName(item.game) + " OST";
      musicPlayer.appendChild(el("h3", "music-player__title", title));
      if (Array.isArray(item.tracks) && item.tracks.length) {
        var header = el("div", "music-track-heading");
        ["#", "TITLE", "TIME"].forEach(function (label) { header.appendChild(el("span", "", label)); });
        header.setAttribute("aria-hidden", "true");
        musicPlayer.appendChild(header);
        var trackList = el("ol", "music-tracks");
        var player = document.createElement("audio");
        player.preload = "none";
        activeMusicAudio = player;
        var selectedTrack = item.tracks.findIndex(function (track) { return !!track.audio; });
        var trackButtons = [];
        var bar = el("div", "music-controls");
        var toggle = el("button", "music-toggle", "▶");
        toggle.type = "button";
        toggle.disabled = selectedTrack < 0;
        var seek = document.createElement("input");
        seek.type = "range";
        seek.className = "music-seek";
        seek.min = "0";
        seek.max = "100";
        seek.step = "0.1";
        seek.value = "0";
        seek.disabled = true;
        seek.setAttribute("aria-label", "Seek within track");
        var syncSeek = function () {
          var duration = player.duration;
          if (!Number.isFinite(duration) || duration <= 0) duration = Number((item.tracks[selectedTrack] || {}).duration);
          var hasDuration = Number.isFinite(duration) && duration > 0;
          seek.disabled = !hasDuration;
          seek.max = hasDuration ? String(duration) : "100";
          seek.value = String(hasDuration ? player.currentTime || 0 : 0);
          var progress = hasDuration ? Math.min(100, Math.max(0, Number(seek.value) / duration * 100)) : 0;
          seek.style.setProperty("--played", progress + "%");
        };
        var status = el("p", "music-status");
        status.setAttribute("role", "status");
        var syncPlayback = function () {
          var track = item.tracks[selectedTrack];
          toggle.textContent = player.paused ? "▶" : "Ⅱ";
          toggle.setAttribute("aria-label", (player.paused ? "Play " : "Pause ") + (track ? track.title : "soundtrack"));
          trackButtons.forEach(function (button, i) { button.setAttribute("aria-pressed", String(i === selectedTrack)); });
        };
        var playTrack = function (trackIndex) {
          var track = item.tracks[trackIndex];
          if (!track || !track.audio) return;
          if (selectedTrack !== trackIndex || !player.getAttribute("src")) {
            player.pause();
            selectedTrack = trackIndex;
            player.src = track.fallbackAudio && !player.canPlayType("audio/flac") ? track.fallbackAudio : track.audio;
            seek.value = "0";
            seek.disabled = true;
            seek.style.setProperty("--played", "0%");
          } else if (!player.paused) {
            player.pause();
            return;
          }
          status.textContent = "";
          syncPlayback();
          syncSeek();
          player.play().catch(function () { status.textContent = "Unable to play this track. Try again."; syncPlayback(); });
        };
        item.tracks.forEach(function (track, trackIndex) {
          var row = el("li", "");
          var button = el("button", "music-track");
          button.type = "button";
          button.disabled = !track.audio;
          var trackTitle = track.title || "Track " + String(trackIndex + 1).padStart(2, "0");
          button.setAttribute("aria-label", trackTitle + (track.audio ? " — play or pause" : " — coming soon"));
          button.appendChild(el("span", "music-track__number", String(trackIndex + 1).padStart(2, "0")));
          var label = el("span", "music-track__label");
          label.appendChild(el("span", "music-track__title", trackTitle));
          label.appendChild(el("span", "music-track__artist", item.artist || "Kay_N"));
          button.appendChild(label);
          var seconds = Number(track.duration);
          var durationText = Number.isFinite(seconds) && seconds > 0
            ? Math.floor(seconds / 60) + ":" + String(Math.floor(seconds % 60)).padStart(2, "0")
            : "--:--";
          var durationLabel = el("span", "music-track__duration", durationText);
          button.appendChild(durationLabel);
          button.addEventListener("click", function () { playTrack(trackIndex); });
          trackButtons.push(button);
          row.appendChild(button);
          trackList.appendChild(row);
        });
        toggle.addEventListener("click", function () { playTrack(selectedTrack); });
        seek.addEventListener("input", function () {
          if (!seek.disabled) {
            player.currentTime = Number(seek.value);
            syncSeek();
          }
        });
        ["loadedmetadata", "durationchange", "timeupdate"].forEach(function (event) { player.addEventListener(event, syncSeek); });
        ["play", "pause", "ended"].forEach(function (event) { player.addEventListener(event, syncPlayback); });
        player.addEventListener("error", function () { status.textContent = "Unable to load this track. Try again."; });
        syncPlayback();
        bar.appendChild(toggle);
        bar.appendChild(seek);
        musicPlayer.appendChild(trackList);
        musicPlayer.appendChild(bar);
        musicPlayer.appendChild(status);
        musicPlayer.appendChild(player);
      } else if (item.audio) {
        var audio = document.createElement("audio");
        activeMusicAudio = audio;
        audio.controls = true;
        audio.preload = "metadata";
        audio.src = item.audio;
        audio.setAttribute("aria-label", title + " audio player");
        musicPlayer.appendChild(audio);
      } else {
        musicPlayer.appendChild(el("p", "music-player__empty", item.note || "I have not uploaded this soundtrack yet."));
      }
    };
    musicItems.forEach(function (item, index) {
      var card = el("button", "music-card");
      card.type = "button";
      card.setAttribute("aria-pressed", "false");
      card.setAttribute("aria-label", "Load " + (item.title || cleanName(item.game) + " soundtrack"));
      var cover = el("span", "music-cover");
      if (item.model) {
        var model = document.createElement("model-viewer");
        model.className = "music-model";
        if (item.modelScale) model.style.setProperty("--music-model-scale", String(0.8925 * item.modelScale));
        model.setAttribute("loading", "eager");
        model.setAttribute("src", item.model);
        model.setAttribute("alt", item.title || "Soundtrack CD model");
        model.setAttribute("camera-orbit", item.modelOrbit || (Math.random() * 360).toFixed(0) + "deg 75deg auto");
        model.setAttribute("rotation-per-second", item.modelRotation || "18deg");
        model.setAttribute("auto-rotate-delay", "0");
        model.setAttribute("auto-rotate", "");
        model.setAttribute("disable-zoom", "");
        model.setAttribute("interaction-prompt", "none");
        bindModelSelection(model, item);
        card.__model = model;
        cover.appendChild(model);
      } else {
        cover.appendChild(el("span", "music-model-space", "MODEL PENDING"));
      }
      card.appendChild(cover);
      card.appendChild(el("span", "music-card__label", item.game || item.title || "Untitled"));
      card.addEventListener("click", function () { selectMusic(item, index); });
      musicCards.push(card);
      musicLibrary.appendChild(card);
    });
    for (var musicSlot = musicItems.length; musicSlot < 9; musicSlot++) {
      var unknownMusic = el("div", "music-card music-card--unknown");
      unknownMusic.appendChild(el("span", "music-card__label", "???"));
      musicLibrary.appendChild(unknownMusic);
    }
    if (musicCards.length) selectMusic(musicItems[0], 0);
  }

  var wbName = pageElement("wb-name");

  var modelViewer = function (g, name, interactive) {
    var model = el("model-viewer", interactive ? "display-model" : "game-model");
    model.setAttribute("src", g.model);
    model.setAttribute("alt", name + " 3D model");
    var scale = g.modelDisplayScale || 1;
    if (!interactive) scale *= 1.14;
    model.style.scale = String(scale);
    model.setAttribute("auto-rotate", "");
    model.setAttribute("auto-rotate-delay", "0");
    var speed = (parseFloat(g.modelRotation) || 18) * (0.35 + Math.random() * 0.45) + 0.4;
    model.setAttribute("rotation-per-second", (Math.random() < 0.5 ? -speed : speed).toFixed(1) + "deg");
    model.setAttribute("camera-orbit", g.modelOrbit || (Math.random() * 360).toFixed(0) + "deg 78deg auto");
    model.style.setProperty("--float-duration", (5 + Math.random() * 4).toFixed(2) + "s");
    model.style.setProperty("--float-delay", (-Math.random() * 9).toFixed(2) + "s");
    model.setAttribute("environment-image", "neutral");
    model.setAttribute("shadow-intensity", "0");
    model.setAttribute("interaction-prompt", "none");
    model.setAttribute("loading", "eager");
    bindModelSelection(model, g);
    if (interactive) {
      model.setAttribute("camera-controls", "");
      model.setAttribute("touch-action", "pan-y");
    } else {
      model.setAttribute("aria-hidden", "true");
      model.setAttribute("tabindex", "-1");
    }
    return model;
  };

  function bindModelSelection(model, g) {
    var restingOrbit = model.getAttribute("camera-orbit");
    var selected = false;
    var viewportActive = true;
    model.__setViewportActive = function (active) {
      viewportActive = active;
      model.toggleAttribute("auto-rotate", active && !selected);
      model.style.animationPlayState = active ? "running" : "paused";
    };
    watchPreview(model);
    var turnFrame = 0;
    var settleAnimation = null;
    model.__setSelected = function (value) {
      if (selected === value && value) return;
      selected = value;
      cancelAnimationFrame(turnFrame);
      turnFrame = 0;
      var rock = typeof getComputedStyle === "function" ? getComputedStyle(model).rotate : "none";
      if (settleAnimation) settleAnimation.cancel();
      model.style.animation = value ? "none" : "";
      if (value && model.animate && rock !== "none") {
        settleAnimation = model.animate([{rotate: rock}, {rotate: "0deg"}], {
          duration: 650, easing: "cubic-bezier(.22, 1, .36, 1)"
        });
      }
      model.style.rotate = value ? "0deg" : "";
      if (!value) {
        if (g.modelFrontPolar != null) model.setAttribute("camera-orbit", restingOrbit);
        model.toggleAttribute("auto-rotate", viewportActive);
        return;
      }
      model.removeAttribute("auto-rotate");
      if (!model.loaded || typeof model.getCameraOrbit !== "function") return;
      var start = model.turntableRotation;
      var orbit = model.getCameraOrbit();
      var target = orbit.theta - (g.modelFrontYaw || 0) * Math.PI / 180;
      if (g.modelFrontPolar != null) {
        model.setAttribute("camera-orbit", orbit.theta + "rad " + g.modelFrontPolar + "deg " + orbit.radius + "m");
      }
      var delta = Math.atan2(Math.sin(target - start), Math.cos(target - start));
      var duration = 380 + Math.abs(delta) / Math.PI * 360;
      var began = performance.now();
      var turn = function (now) {
        if (!selected) return;
        var progress = Math.min(1, (now - began) / duration);
        var eased = progress * progress * progress * (progress * (progress * 6 - 15) + 10);
        model.resetTurntableRotation(start + delta * eased);
        if (progress < 1) turnFrame = requestAnimationFrame(turn);
        else turnFrame = 0;
      };
      turnFrame = requestAnimationFrame(turn);
    };
    model.addEventListener("load", function () {
      if (selected) {
        selected = false;
        model.__setSelected(true);
      }
    });
  }

  function orderedGames(games) {
    var releaseTime = function (game) {
      var time = Date.parse(game.releaseDate || "");
      return Number.isFinite(time) ? time : 0;
    };
    return games.map(function (game, index) { return {game: game, index: index}; }).sort(function (a, b) {
      var featured = Number(!!b.game.featured) - Number(!!a.game.featured);
      if (featured) return featured;
      var aReleased = a.game.released !== false;
      var bReleased = b.game.released !== false;
      if (aReleased !== bReleased) return aReleased ? -1 : 1;
      return (aReleased ? releaseTime(b.game) - releaseTime(a.game) : 0) || a.index - b.index;
    });
  }

  var shelf = pageElement("games-shelf");
  var archiveGames = orderedGames(KN.games || []);
  var gameButtons = [];
  var gameSelectSound = shelf ? new Audio("3D_Model/Display_Audio/GameSelect_SFX.mp3") : null;
  if (gameSelectSound) {
    gameSelectSound.preload = "auto";
    gameSelectSound.volume = 10 ** (-7 / 20);
  }
  var requireGameModel = shelf && shelf.dataset.requireModel === "true";
  if (shelf && KN.games) {
    archiveGames.forEach(function (entry) {
      var g = entry.game;
      var index = entry.index;

      if (requireGameModel && !g.model) {
        var pending = el("li");
        var holder = el("span", "cart cart--pending");
        var space = el("span", "cart__model-space");
        space.setAttribute("aria-hidden", "true");
        holder.appendChild(space);
        holder.appendChild(el("span", "cart__name", String(g.title || g.name || "UNTITLED").replace(/^\s*\[\s*|\s*\]\s*$/g, "").trim()));
        pending.appendChild(holder);
        shelf.appendChild(pending);
        return;
      }
      var li = el("li");
      var a = el("button", "cart");
      a.type = "button";
      a.setAttribute("aria-controls", "display");
      a.setAttribute("aria-pressed", "false");
      a.addEventListener("click", function () {
        gameSelectSound.currentTime = 0;
        void gameSelectSound.play().catch(function () {});
        if (activeGame !== g) selectGame(g, index);
      });
      gameButtons[index] = a;
      var title = String(g.title || g.name || "UNTITLED").replace(/^\s*\[\s*|\s*\]\s*$/g, "").trim();
      a.setAttribute("aria-label", "Load " + title);
      if (g.model) {
        var tileModel = modelViewer(g, title, false);
        a.__model = tileModel;
        a.appendChild(tileModel);
        var modelState = el("span", "cart__model-state", "loading…");
        modelState.setAttribute("aria-hidden", "true");
        tileModel.addEventListener("load", function () { modelState.hidden = true; });
        tileModel.addEventListener("error", function () { modelState.textContent = "model unavailable"; });
        a.appendChild(modelState);
      } else if (g.thumbnail) {
        var icon = el("img", "cart__image");
        icon.src = g.thumbnail; icon.alt = ""; icon.loading = "lazy";
        a.appendChild(icon);
      }
      a.appendChild(el("span", "cart__name", title));
      var meta = el("span", "cart__meta");
      meta.appendChild(el("span", "cart__year", g.year || ""));
      meta.appendChild(el("span", "cart__state"));
      a.appendChild(meta);
      li.appendChild(a);
      shelf.appendChild(li);
    });

    var d = KN.Protocols || {};
    var minimum = Number(shelf.dataset.minSlots) || 0;
    var slots = Math.max(d.emptySlots || 0, minimum - shelf.children.length);
    for (var s = 0; s < slots; s++) {
      var li2 = el("li");
      var empty = el("span", "cart cart--pending cart--unknown");
      var blankModel = el("span", "cart__model-space");
      blankModel.setAttribute("aria-hidden", "true");
      empty.appendChild(blankModel);
      empty.appendChild(el("span", "cart__name", d.emptyTitle || "???"));
      li2.appendChild(empty);
      shelf.appendChild(li2);
    }
  }

  var archiveRow = function (entry) {
    var li = logRow(entry);
    var detailed = !!(entry.desc || entry.media);

    var caret = el("span", "log__caret", detailed ? "▸" : "");
    li.insertBefore(caret, li.firstChild);
    if (!detailed) return li;

    li.classList.add("is-expandable");

    var link = li.querySelector(".log__link");
    if (link && !entry.url) link.removeAttribute("href");

    var detail = el("div", "log__detail");
    detail.hidden = true;
    li.appendChild(detail);

    var built = false;
    var toggle = function () {
      var opening = detail.hidden;
      if (opening && !built) {
        built = true;
        if (entry.desc) detail.appendChild(phify(el("p", "log__desc"), entry.desc));
        if (entry.media) {
          var m = el("div", "log__media");
          mediaInto(m, entry.media, entry.title);
          detail.appendChild(m);
        }
      }
      detail.hidden = !opening;
      li.classList.toggle("is-open", opening);
      caret.textContent = opening ? "▾" : "▸";
      li.setAttribute("aria-expanded", opening ? "true" : "false");
    };

    li.setAttribute("role", "button");
    li.setAttribute("aria-expanded", "false");
    li.tabIndex = 0;
    li.addEventListener("click", function (ev) {
      var path = (ev.composedPath && ev.composedPath()) || [];
      for (var i = 0; i < path.length; i++) {
        var n = path[i];
        if (n === li) break;
        if (n.nodeType !== 1) continue;
        if (n.classList.contains("log__detail")) return;
        if (n.tagName === "A" && n.hasAttribute("href")) return;
      }
      toggle();
    });
    li.addEventListener("keydown", function (ev) {
      if (ev.key === "Enter" || ev.key === " ") { ev.preventDefault(); toggle(); }
    });
    return li;
  };

  var archive = pageElement("archive");
  if (archive) {
    var year = null, list = null;
    logs.forEach(function (e) {
      var y = e.date.slice(0, 4);
      if (y !== year) {
        year = y;
        archive.appendChild(el("p", "log__year", "- " + y + " -"));
        list = el("ol", "log");
        archive.appendChild(list);
      }
      list.appendChild(archiveRow(e));
    });
  }

  var buildList = function (g) {
    var out = [];
    var d = g.downloads;
    if (Array.isArray(d)) {
      d.forEach(function (x) {
        if (x && (x.file || x.url)) {
          out.push({ os: x.os || x.name || "download", file: x.file || x.url, size: x.size || "" });
        }
      });
    } else if (d && typeof d === "object") {
      Object.keys(d).forEach(function (k) {
        var v = d[k];
        if (!v) return;
        if (typeof v === "string") out.push({ os: k, file: v, size: "" });
        else if (v.file || v.url) out.push({ os: k, file: v.file || v.url, size: v.size || "" });
      });
    }
    if (!out.length && g.download) out.push({ os: "download", file: g.download, size: "" });
    return out;
  };

  var buildMenu = function (builds) {
    var wrap = el("span", "dlmenu");
    var btn = el("button", "btn btn--dl", "▼ download build");
    btn.type = "button";
    btn.setAttribute("aria-haspopup", "true");
    btn.setAttribute("aria-expanded", "false");
    var list = el("div", "dlmenu__list");
    list.hidden = true;

    builds.forEach(function (b) {
      var a = el("a", "dlmenu__item");
      a.href = b.file;
      a.setAttribute("download", "");
      a.appendChild(el("span", "dlmenu__os", b.os));
      a.appendChild(el("span", "dlmenu__sz", b.size || ""));
      list.appendChild(a);
    });

    var close = function () {
      list.hidden = true;
      btn.setAttribute("aria-expanded", "false");
    };
    var open = function () {

      root.querySelectorAll(".dlmenu__list").forEach(function (o) { o.hidden = true; });
      list.hidden = false;
      btn.setAttribute("aria-expanded", "true");
    };
    btn.addEventListener("click", function (e) {
      e.stopPropagation();
      if (list.hidden) open(); else close();
    });
    list.addEventListener("click", function (e) { e.stopPropagation(); });
    root.addEventListener("click", close);
    document.addEventListener("keydown", function (e) {
      if (e.key === "Escape" && !list.hidden) { close(); btn.focus(); }
    });

    wrap.appendChild(btn);
    wrap.appendChild(list);
    return wrap;
  };

  var gameName = function (value) {
    return String(value || "").replace(/^\s*\[\s*|\s*\]\s*$/g, "").trim();
  };
  var gameSlug = function (game) {
    return gameName(game.title || game.name).toLowerCase();
  };
  var requestedGame = new URLSearchParams(pageURL.search).get("game");
  var gameMedia = function (game) {
    var media = (Array.isArray(game.media) ? game.media : [game.media]).filter(srcOf);
    var project = KN.project || {};
    if (gameSlug(project) === gameSlug(game)) {
      var extras = Array.isArray(project.media) ? project.media : [project.media];
      extras.forEach(function (item) {
        if (srcOf(item) && !media.some(function (existing) { return srcOf(existing) === srcOf(item); })) media.push(item);
      });
    }
    return media;
  };
  var appendDownloadButtons = function (container, builds, name) {
    builds.forEach(function (build) {
      var link = el("a", "btn btn--dl", "↓ " + build.os);
      link.href = build.file;
      link.setAttribute("download", "");
      link.setAttribute("aria-label", "Download " + name + " for " + build.os);
      container.appendChild(link);
    });
  };
  var activeGame;
  var detailPage = pageElement("game-detail");
  var gameDetailsUrl = function (game) {
    return "game.html?game=" + encodeURIComponent(gameSlug(game));
  };
  var selectGame = function (g, index) {
    if (!wbName) return;
    activeGame = g;
    var name = gameName(g.title || g.name) || "UNTITLED";
    var released = g.released !== false;
    var status = g.status || (released ? "released" : "in development");
    wbName.textContent = name;
    pageElement("display-status").textContent = status;
    gameButtons.forEach(function (button, i) {
      if (button) {
        button.setAttribute("aria-pressed", String(i === index));
        if (button.__model) button.__model.__setSelected(i === index);
      }
    });

    var media = gameMedia(g);
    var holder = pageElement("wb-media");
    if (maxed && holder.contains(maxed)) unmaximise();
    holder.querySelectorAll("audio, video").forEach(function (player) { player.pause(); });
    if (!holder.__monitor || !media.some(srcOf)) {
      holder.replaceChildren(el("div", "artslot", media.some(srcOf) ? "loading media…" : "no media yet"));
    }
    mediaInto(holder, media, name);

  };
  var renderGame = function (g, details) {
      var sec = el("section", "panel release");
      var head = el("div", "panel__head");
      var name = gameName(g.title || g.name);
      if (details) {
        head.appendChild(el("h2", "panel__title", name));
      } else head.appendChild(phify(el("span", "panel__title"), g.title));
      var out = g.released !== false;
      var status = g.status || (out ? "released" : "in development");
      var meta = [g.version, [status, g.year].filter(Boolean).join(" ")].filter(Boolean).join(" · ");
      head.appendChild(el("span", "panel__meta", meta));
      sec.appendChild(head);
      var body = el("div", "panel__body feature");
      var fig = el("figure", "feature__screen");
      if (details) {
        var media = gameMedia(g);
        fig.classList.add("game-detail-media");
        ["youtube", "image"].forEach(function (kind) {
          media.filter(function (item) { return kindOf(srcOf(item)) === kind; }).forEach(function (item, i) {
            var mediaElement = kind === "youtube"
              ? buildYouTube(srcOf(item), name + " trailer", true)
              : buildOne(item, name + " screenshot " + (i + 1));
            if (kind === "image" && item.monitorZoom > 1) {
              var crop = el("div", "game-detail-image-crop");
              crop.style.setProperty("--image-zoom", String(item.monitorZoom));
              crop.appendChild(mediaElement);
              mediaElement = crop;
            }
            fig.appendChild(mediaElement);
          });
        });
      } else {
        var slot = el("div", "artslot");
        slot.appendChild(el("span", "artslot__mark", "▢"));
        slot.appendChild(el("span", null, "media slot - image or video"));
        fig.appendChild(slot);
        mediaInto(fig, g.media, name);
      }
      if (!details) body.appendChild(fig);
      var info = el("div", "feature__info");
      if (details) {
        var sections = (g.pitch || g.desc || "").split(/^\/\/Controls\/\/\s*$/im);
        if (sections[0].trim()) {
          info.appendChild(el("h2", null, "About this game"));
          info.appendChild(el("p", "game-detail-copy", sections[0].trim()));
        }
        if (sections[1] && sections[1].trim()) {
          info.appendChild(el("h2", null, "Controls"));
          info.appendChild(el("p", "game-detail-copy", sections[1].trim()));
        }
      } else info.appendChild(phify(el("p", "feature__pitch"), g.pitch || ""));

      var specs = g.specs || g.platforms || g.Platforms || "";
      if (specs) {
        if (details) info.appendChild(el("h2", null, "Platforms"));
        info.appendChild(phify(el("p", details ? "game-detail-copy" : "feature__specs"), specs));
      }
      var dl = el("p", "dl");

      if (!out) {
        dl.appendChild(el("span", "btn btn--locked", g.lockedLabel || "⊘ build sealed"));
        if (g.itch) {
          var soonItch = el("span", "soon", "itch.io ");
          soonItch.appendChild(el("i", null, "coming soon"));
          dl.appendChild(soonItch);
        }
      } else {
        var builds = buildList(g);
        if (details) {
          dl.classList.add("game-detail-downloads");
          var windowsBuilds = builds.filter(function (build) { return /^windows$/i.test(build.os); });
          var otherBuilds = builds.filter(function (build) { return !/^windows$/i.test(build.os); });
          appendDownloadButtons(dl, windowsBuilds.concat(otherBuilds), name);
        } else if (builds.length === 1) {
          var b = el("a", "btn btn--dl", "▼ download build");
          b.href = builds[0].file;
          b.setAttribute("download", "");
          dl.appendChild(b);
        } else if (builds.length > 1) {
          dl.appendChild(buildMenu(builds));
        }

        var itchUrl = (g.itch && g.itch !== "#") ? g.itch : (KN.itch || "");
        if (itchUrl && itchUrl !== "#") {
          var it = el("a", "btn", "itch.io");
          it.href = itchUrl;
          it.target = "_blank";
          it.rel = "noopener";
          dl.appendChild(it);
        }
      }
      if (KN.steamSoon) {
        var s = el("span", "soon", "steam ");
        s.appendChild(el("i", null, "coming soon"));
        dl.appendChild(s);
      } else if (KN.steam) {
        var st = el("a", "btn", "steam");
        st.href = KN.steam;
        dl.appendChild(st);
      }
      info.appendChild(dl);
      if (details) {
        var entry = logs.find(function (log) {
          return log.tag === "devlog" && gameName(log.title.split(":").pop()).toLowerCase() === gameSlug(g);
        });
        if (entry) {
          var devlog = el("details", "display-details game-devlog");
          devlog.appendChild(el("summary", null, "Devlog"));
          var devlogContent = el("div", "game-devlog__content");
          devlogContent.appendChild(el("p", null, entry.title + " · " + prettyDate(entry.date)));
          if (entry.desc) devlogContent.appendChild(phify(el("p", "game-detail-copy"), entry.desc));
          if (entry.url) {
            var logLink = el("a", "game-details-link", "Read the full devlog");
            logLink.href = entry.url;
            devlogContent.appendChild(logLink);
          }
          devlog.appendChild(devlogContent);
          info.appendChild(devlog);
        }
      }
      if (!details) info.appendChild(el("p", "dl__note", out
        ? "direct download, no launcher, no account. unzip and run."
        : (g.lockedNote || "no build has been released yet.")));
      body.appendChild(info);
      if (details) body.appendChild(fig);
      sec.appendChild(body);
      return sec;
  };
  if (wbName) {
    var availableGames = archiveGames.filter(function (entry) { return !requireGameModel || entry.game.model; });
    var match = availableGames.find(function (entry) { return gameSlug(entry.game) === requestedGame; });
    if (match && new URLSearchParams(location.search).get("view") === "details") {
      navigate(gameDetailsUrl(match.game), { replace: true });
    } else {
      var first = match || availableGames[0];
      if (first) selectGame(first.game, first.index);
      else if (!requireGameModel) selectGame(Object.assign({released: false}, KN.project || {}), -1);
    }
  } else if (detailPage) {
    var game = (KN.games || []).find(function (entry) { return gameSlug(entry) === requestedGame; });
    if (game) {
      detailPage.appendChild(renderGame(game, true));
    } else detailPage.appendChild(el("h1", null, "Game not found"));
  }
  var releases = pageElement("releases");
  if (releases) {
    (KN.games || []).forEach(function (game) { releases.appendChild(renderGame(game, false)); });
  }

  var bio = pageElement("bio");
  if (bio && KN.bio) {
    KN.bio.forEach(function (p) { bio.appendChild(phify(el("p"), p)); });
  }
  return {
    selectRequestedGame: function (url) {
      if (!wbName) return;
      var game = archiveGames.find(function (entry) { return gameSlug(entry.game) === url.searchParams.get("game"); });
      if (game && activeGame !== game.game) selectGame(game.game, game.index);
    },
    deactivate: function () {
      unmaximise();
      root.querySelectorAll("video, audio").forEach(function (player) { player.pause(); });
      root.querySelectorAll(".yt iframe").forEach(function (iframe) {
        var src = iframe.src;
        iframe.src = src.replace(/&autoplay=1/g, "");
      });
      if (root.__pauseTerminal) root.__pauseTerminal();
      if (homeMonitor && homeMonitor.__monitor) homeMonitor.__monitor.suspend();
    },
    activate: function () {
      if (homeMonitor && homeMonitor.__monitor) homeMonitor.__monitor.resume();
      previewNodes.forEach(function (node) { if (root.contains(node) && node.isConnected) syncPreview(node); });
      if (root.__resumeTerminal) root.__resumeTerminal();
    }
  };
  }

  var frameRoot = document.querySelector(".frame");
  var initialMain = frameRoot.querySelector("main");
  var sharedHeadline = initialMain.querySelector(".headline-report");
  function prepareHeadline(node) {
    var group = node.querySelector(".headline-report__group");
    var copy = group.cloneNode(true);
    copy.setAttribute("aria-hidden", "true");
    copy.setAttribute("inert", "");
    copy.querySelectorAll("a").forEach(function (link) { link.tabIndex = -1; });
    node.querySelector(".headline-report__track").appendChild(copy);
    node.querySelectorAll(".js-discord").forEach(function (link) { link.href = KN.discord || "#"; });
    node.querySelectorAll(".js-twitter").forEach(function (link) { link.href = KN.twitter || "#"; });
    node.querySelectorAll('a[href="#games"]').forEach(function (link) { link.href = "index.html#games"; });
    node.classList.add("is-ready", "shared-headline");
    frameRoot.querySelector(".v2-masthead").after(node);
  }
  if (sharedHeadline) prepareHeadline(sharedHeadline);

  var pages = new Map();
  var templates = new Map();
  var currentURL = new URL(location.href);
  var navigationId = 0;
  var currentPage;
  var supported = /^(?:index|about|contact|game|games|log)\.html$/;
  function routeKey(url) {
    var file = url.pathname.split("/").pop() || "index.html";
    return file === "game.html" ? file + "?game=" + (url.searchParams.get("game") || "") : file;
  }
  function isLocalPage(url) {
    return url.origin === location.origin && new URL(".", url).pathname === new URL(".", location.href).pathname &&
      supported.test(url.pathname.split("/").pop() || "index.html");
  }
  function fetchPage(url) {
    var key = url.pathname;
    if (!templates.has(key)) {
      var response = fetch(key).then(function (response) {
        if (!response.ok) throw Error("Page unavailable");
        return response.text();
      }).then(function (html) { return new DOMParser().parseFromString(html, "text/html"); });
      templates.set(key, response);
      response.catch(function () { templates.delete(key); });
    }
    return templates.get(key);
  }
  function rememberPage(main, footer, url, hasHeadline, meta) {
    var page = { main: main, footer: footer, hasHeadline: hasHeadline, meta: meta, controller: initializePage(main, url) };
    pages.set(routeKey(url), page);
    return page;
  }
  function scrollToPage(url, position) {
    var anchor = url.hash && document.getElementById(url.hash.slice(1));
    if (anchor && anchor.closest("[hidden]")) anchor = currentPage.main.querySelector("#" + CSS.escape(anchor.id));
    if (position != null) window.scrollTo({ top: position, behavior: "instant" });
    else if (anchor) anchor.scrollIntoView({ behavior: "instant" });
    else window.scrollTo({ top: 0, behavior: "instant" });
  }
  function activatePage(page, url, position) {
    if (currentPage !== page) {
      currentPage.controller.deactivate();
      currentPage.main.hidden = true;
      if (currentPage.footer) currentPage.footer.hidden = true;
      // Keep the home models mounted; detach other cached pages to avoid duplicate IDs.
      if (!currentPage.main.querySelector("#wb-media")) {
        currentPage.main.remove();
        if (currentPage.footer) currentPage.footer.remove();
      }
      if (!page.main.isConnected) {
        frameRoot.appendChild(page.main);
        if (page.footer) frameRoot.appendChild(page.footer);
      }
      page.main.hidden = false;
      if (page.footer) page.footer.hidden = false;
      currentPage = page;
      page.controller.activate();
    }
    if (sharedHeadline) sharedHeadline.hidden = !page.hasHeadline;
    var description = document.querySelector('meta[name="description"]');
    if (description) description.content = page.meta || "Kay_N";
    syncNavigation();
    scrollToPage(url, position);
  }
  var offlineNavigation = location.protocol === "file:";
  var initialDescription = document.querySelector('meta[name="description"]');
  currentPage = rememberPage(initialMain, frameRoot.querySelector("footer"), currentURL, Boolean(sharedHeadline), initialDescription && initialDescription.content);
  history.scrollRestoration = "manual";
  history.replaceState({ scrollY: window.scrollY }, "", currentURL);
  function saveScroll() {
    if (location.href === currentURL.href) history.replaceState({ scrollY: window.scrollY }, "", currentURL);
  }
  window.addEventListener("scroll", saveScroll, { passive: true });

  async function navigate(href, options = {}) {
    var url = new URL(href, location.href);
    if (!isLocalPage(url) || offlineNavigation) { location.assign(url.href); return; }
    if (url.pathname.endsWith("/index.html") && url.searchParams.get("view") === "details" && url.searchParams.get("game")) {
      url = new URL("game.html?game=" + encodeURIComponent(url.searchParams.get("game")), url);
    }
    var id = ++navigationId;
    try {
      var key = routeKey(url);
      var page = pages.get(key);
      if (!page) {
        var doc = await fetchPage(url);
        if (id !== navigationId) return;
        var main = doc.querySelector(".frame > main");
        if (!main) throw Error("Page content unavailable");
        var headline = main.querySelector(".headline-report");
        if (headline && !sharedHeadline) { sharedHeadline = document.importNode(headline, true); prepareHeadline(sharedHeadline); }
        if (headline) headline.remove();
        var footer = doc.querySelector(".frame > footer");
        main = document.importNode(main, true);
        main.hidden = true;
        frameRoot.appendChild(main);
        if (footer) { footer = document.importNode(footer, true); footer.hidden = true; frameRoot.appendChild(footer); }
        var meta = doc.querySelector('meta[name="description"]');
        page = rememberPage(main, footer, url, Boolean(headline), meta && meta.content);
        document.dispatchEvent(new CustomEvent("kn:page-created", { detail: main }));
      }
      if (id !== navigationId) return;
      if (!options.pop) {
        saveScroll();
        if (options.replace) history.replaceState({ scrollY: 0 }, "", url);
        else if (url.href !== currentURL.href) history.pushState({ scrollY: 0 }, "", url);
      }
      currentURL = url;
      if (key === "index.html" && url.searchParams.has("game")) page.controller.selectRequestedGame(url);
      activatePage(page, url, options.position);
    } catch (error) {
      if (id === navigationId) location.assign(url.href);
    }
  }
  document.addEventListener("click", function (event) {
    if (event.defaultPrevented || event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
    var link = event.target.closest("a[href]");
    if (!link || link.download || link.hasAttribute("download") || (link.target && link.target !== "_self")) return;
    var url = new URL(link.href, location.href);
    if (offlineNavigation || !isLocalPage(url)) return;
    event.preventDefault();
    navigate(url);
  });
  window.addEventListener("popstate", function (event) { navigate(location.href, { pop: true, position: event.state && event.state.scrollY }); });
  // Warm the small HTML templates without delaying the first paint or media playback.
  if (!offlineNavigation) {
    var preloadPages = function () {
      ["index.html", "contact.html", "about.html", "game.html", "log.html", "games.html"].forEach(function (file) {
        var url = new URL(file, location.href);
        if (url.pathname !== currentURL.pathname) fetchPage(url).catch(function () {});
      });
    };
    if (window.requestIdleCallback) requestIdleCallback(preloadPages, { timeout: 1500 });
    else setTimeout(preloadPages, 500);
  }
})();
