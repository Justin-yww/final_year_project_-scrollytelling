(function () {
  "use strict";

  var SPACING = 24;
  var RADIUS = 150;
  var BASE_R = 1.2;
  var HOVER_R = 2.3;
  var BASE_A = 0.13;
  var HOVER_A = 0.38;

  function parseColor(value) {
    var v = (value || "").trim();
    var hex = v.match(/^#([0-9a-f]{3}|[0-9a-f]{6})$/i);
    if (hex) {
      var h = hex[1];
      if (h.length === 3) h = h[0] + h[0] + h[1] + h[1] + h[2] + h[2];
      var n = parseInt(h, 16);
      return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
    }
    var rgb = v.match(/rgba?\(\s*([\d.]+)[,\s]+([\d.]+)[,\s]+([\d.]+)/i);
    if (rgb) return [Number(rgb[1]), Number(rgb[2]), Number(rgb[3])];
    return [138, 137, 129];
  }

  function readToken(name) {
    var raw = getComputedStyle(document.documentElement).getPropertyValue(name);
    return parseColor(raw);
  }

  function rgba(rgb, a) {
    return "rgba(" + rgb[0] + "," + rgb[1] + "," + rgb[2] + "," + a + ")";
  }

  function mix(a, b, t) {
    return [
      a[0] + (b[0] - a[0]) * t,
      a[1] + (b[1] - a[1]) * t,
      a[2] + (b[2] - a[2]) * t
    ];
  }

  function diamond(ctx, x, y, r) {
    ctx.moveTo(x, y - r);
    ctx.lineTo(x + r, y);
    ctx.lineTo(x, y + r);
    ctx.lineTo(x - r, y);
    ctx.closePath();
  }

  class DotBackground extends HTMLElement {
    connectedCallback() {
      this._desktopMql = window.matchMedia("(min-width: 1024px) and (pointer: fine)");
      this._reduceMql = window.matchMedia("(prefers-reduced-motion: reduce)");
      this._onGate = this.sync.bind(this);
      this._onResize = this.schedule.bind(this);
      this._onMove = this.onMove.bind(this);
      this._onLeave = this.onLeave.bind(this);
      this._desktopMql.addEventListener("change", this._onGate);
      this._reduceMql.addEventListener("change", this._onGate);
      this._pointer = null;
      this._rafId = 0;
      this.sync();
    }

    disconnectedCallback() {
      this._desktopMql.removeEventListener("change", this._onGate);
      this._reduceMql.removeEventListener("change", this._onGate);
      this.teardown();
    }

    sync() {
      if (!this._desktopMql.matches) {
        this.teardown();
        return;
      }
      if (!this._canvas) this.mountCanvas();
      this.bindPointer(this._reduceMql.matches);
      this.schedule();
    }

    mountCanvas() {
      var canvas = document.createElement("canvas");
      canvas.setAttribute("aria-hidden", "true");
      canvas.style.position = "fixed";
      canvas.style.inset = "0";
      canvas.style.width = "100%";
      canvas.style.height = "100%";
      canvas.style.zIndex = "-1";
      canvas.style.pointerEvents = "none";
      this.appendChild(canvas);
      this._canvas = canvas;
      this._ctx = canvas.getContext("2d");
      window.addEventListener("resize", this._onResize);
    }

    bindPointer(reduced) {
      var listening = this._listening && !this._reduced;
      if (reduced) {
        if (listening) this.unbindPointer();
        this._pointer = null;
        this._reduced = true;
        return;
      }
      this._reduced = false;
      if (listening) return;
      window.addEventListener("mousemove", this._onMove, { passive: true });
      document.addEventListener("mouseout", this._onLeave);
      window.addEventListener("blur", this._onLeave);
      this._listening = true;
    }

    unbindPointer() {
      if (!this._listening) return;
      window.removeEventListener("mousemove", this._onMove);
      document.removeEventListener("mouseout", this._onLeave);
      window.removeEventListener("blur", this._onLeave);
      this._listening = false;
    }

    teardown() {
      this.unbindPointer();
      if (this._rafId) {
        cancelAnimationFrame(this._rafId);
        this._rafId = 0;
      }
      window.removeEventListener("resize", this._onResize);
      if (this._canvas) {
        this._canvas.remove();
        this._canvas = null;
        this._ctx = null;
      }
      this._pointer = null;
    }

    onMove(e) {
      this._pointer = { x: e.clientX, y: e.clientY };
      this.schedule();
    }

    onLeave(e) {
      if (e.type === "mouseout" && e.relatedTarget) return;
      if (!this._pointer) return;
      this._pointer = null;
      this.schedule();
    }

    schedule() {
      if (!this._canvas || this._rafId) return;
      this._rafId = requestAnimationFrame(this.draw.bind(this));
    }

    resize() {
      var canvas = this._canvas;
      var dpr = Math.min(window.devicePixelRatio || 1, 2);
      var w = window.innerWidth;
      var h = window.innerHeight;
      var bw = Math.round(w * dpr);
      var bh = Math.round(h * dpr);
      if (canvas.width !== bw || canvas.height !== bh) {
        canvas.width = bw;
        canvas.height = bh;
      }
      this._ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      return { w: w, h: h };
    }

    draw() {
      this._rafId = 0;
      if (!this._canvas) return;
      var size = this.resize();
      var ctx = this._ctx;
      var w = size.w;
      var h = size.h;
      var muted = readToken("--text-muted");
      var accent = readToken("--series-1");
      var pointer = this._reduced ? null : this._pointer;

      ctx.clearRect(0, 0, w, h);
      ctx.fillStyle = rgba(muted, BASE_A);
      ctx.beginPath();

      var cols = Math.ceil(w / SPACING) + 2;
      var rows = Math.ceil(h / SPACING) + 2;
      var hot = [];

      for (var row = -1; row < rows; row++) {
        var y = row * SPACING;
        var offset = (row & 1) ? SPACING / 2 : 0;
        for (var col = -1; col < cols; col++) {
          var x = col * SPACING + offset;
          if (!pointer || x < pointer.x - RADIUS || x > pointer.x + RADIUS || y < pointer.y - RADIUS || y > pointer.y + RADIUS) {
            diamond(ctx, x, y, BASE_R);
            continue;
          }
          var dx = x - pointer.x;
          var dy = y - pointer.y;
          var dist = Math.sqrt(dx * dx + dy * dy);
          if (dist >= RADIUS) diamond(ctx, x, y, BASE_R);
          else hot.push(x, y, dist);
        }
      }
      ctx.fill();

      var i = 0;
      while (i < hot.length) {
        var hx = hot[i++];
        var hy = hot[i++];
        var distH = hot[i++];
        var t = 1 - distH / RADIUS;
        var f = t * t * (3 - 2 * t);
        var r = BASE_R + (HOVER_R - BASE_R) * f;
        var a = BASE_A + (HOVER_A - BASE_A) * f;
        ctx.beginPath();
        diamond(ctx, hx, hy, r);
        ctx.fillStyle = rgba(mix(muted, accent, f), a);
        ctx.fill();
      }
    }
  }

  customElements.define("dot-background", DotBackground);
})();
