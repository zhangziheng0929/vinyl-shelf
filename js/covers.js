/**
 * 封面生成器
 * 用 canvas 为每首歌生成一张「唱片封面」风格的图，避免依赖外部图片，
 * 离线、file:// 打开也能正常显示。
 */
(function () {
  'use strict';

  var FONT = '"Helvetica Neue", Helvetica, Arial, "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", sans-serif';

  function hashString(str) {
    var h = 2166136261;
    for (var i = 0; i < str.length; i++) {
      h ^= str.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return h >>> 0;
  }

  function mulberry32(a) {
    return function () {
      a |= 0;
      a = (a + 0x6d2b79f5) | 0;
      var t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function hexToRgb(hex) {
    var h = String(hex).replace('#', '');
    if (h.length === 3) h = h[0] + h[0] + h[1] + h[1] + h[2] + h[2];
    var n = parseInt(h, 16);
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  }

  function mix(a, b, t) {
    var A = hexToRgb(a);
    var B = hexToRgb(b);
    return (
      'rgb(' +
      Math.round(A[0] + (B[0] - A[0]) * t) + ',' +
      Math.round(A[1] + (B[1] - A[1]) * t) + ',' +
      Math.round(A[2] + (B[2] - A[2]) * t) + ')'
    );
  }

  function rgba(hex, alpha) {
    var c = hexToRgb(hex);
    return 'rgba(' + c[0] + ',' + c[1] + ',' + c[2] + ',' + alpha + ')';
  }

  function paletteFromSeed(seed) {
    var hue = seed % 360;
    var c1 = 'hsl(' + hue + ',58%,42%)';
    var c2 = 'hsl(' + ((hue + 46) % 360) + ',46%,9%)';
    return [c1, c2];
  }

  function drawMotif(ctx, size, type, accent, rnd) {
    var s = size;

    if (type === 'sun') {
      var g = ctx.createRadialGradient(s * 0.68, s * 0.34, 0, s * 0.68, s * 0.34, s * 0.34);
      g.addColorStop(0, rgba(accent, 0.95));
      g.addColorStop(0.62, rgba(accent, 0.35));
      g.addColorStop(1, rgba(accent, 0));
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, s, s);

      ctx.fillStyle = 'rgba(0,0,0,0.18)';
      for (var i = 0; i < 10; i++) {
        ctx.fillRect(0, s * 0.30 + i * s * 0.028, s, s * 0.008);
      }
    } else if (type === 'rings') {
      ctx.strokeStyle = 'rgba(255,255,255,0.20)';
      for (var r = 1; r <= 11; r++) {
        ctx.lineWidth = r === 1 ? 2.2 : 1;
        ctx.beginPath();
        ctx.arc(s * 0.8, s * 0.46, r * s * 0.052, 0, Math.PI * 2);
        ctx.stroke();
      }
      ctx.fillStyle = rgba(accent, 0.9);
      ctx.beginPath();
      ctx.arc(s * 0.8, s * 0.46, s * 0.028, 0, Math.PI * 2);
      ctx.fill();
    } else if (type === 'wave') {
      ctx.lineWidth = s * 0.004;
      for (var k = 0; k < 7; k++) {
        ctx.strokeStyle = rgba(accent, 0.16 + k * 0.05);
        ctx.beginPath();
        for (var x = 0; x <= s; x += 5) {
          var y = s * 0.50 + Math.sin((x / s) * Math.PI * 2.1 + k * 0.55) * s * (0.055 + k * 0.004) + k * s * 0.032;
          if (x === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        }
        ctx.stroke();
      }
    } else if (type === 'grid') {
      ctx.strokeStyle = rgba(accent, 0.24);
      ctx.lineWidth = 1.2;
      var horizon = s * 0.58;
      for (var j = 0; j < 9; j++) {
        var yy = horizon + Math.pow(j / 8, 1.8) * s * 0.5;
        ctx.beginPath();
        ctx.moveTo(0, yy);
        ctx.lineTo(s, yy);
        ctx.stroke();
      }
      for (var v = -6; v <= 6; v++) {
        ctx.beginPath();
        ctx.moveTo(s * 0.5 + v * s * 0.035, horizon);
        ctx.lineTo(s * 0.5 + v * s * 0.20, s);
        ctx.stroke();
      }
      ctx.fillStyle = rgba(accent, 0.85);
      ctx.beginPath();
      ctx.arc(s * 0.5, horizon, s * 0.085, Math.PI, 0);
      ctx.fill();
    } else {
      for (var b = 0; b < 4; b++) {
        ctx.fillStyle = rgba(accent, 0.10 + rnd() * 0.09);
        ctx.beginPath();
        ctx.ellipse(
          rnd() * s,
          rnd() * s,
          s * (0.14 + rnd() * 0.22),
          s * (0.10 + rnd() * 0.18),
          rnd() * Math.PI,
          0,
          Math.PI * 2
        );
        ctx.fill();
      }
    }
  }

  function wrapLines(ctx, text, maxWidth, maxLines) {
    var isCJK = /[\u4e00-\u9fff]/.test(text);
    var units = isCJK ? Array.from(text) : text.split(/\s+/);
    var lines = [];
    var cur = '';
    var truncated = false;

    for (var i = 0; i < units.length; i++) {
      var u = units[i];
      var next = cur ? (isCJK ? cur + u : cur + ' ' + u) : u;
      if (ctx.measureText(next).width <= maxWidth) {
        cur = next;
        continue;
      }
      if (cur) {
        lines.push(cur);
        cur = u;
        if (lines.length >= maxLines) { truncated = true; break; }
      } else {
        lines.push(u);
        cur = '';
      }
    }

    if (cur && lines.length < maxLines) lines.push(cur);
    if (lines.length > maxLines) lines.length = maxLines;

    if (truncated && lines.length) {
      var last = lines[lines.length - 1];
      while (last.length > 1 && ctx.measureText(last + '…').width > maxWidth) {
        last = last.slice(0, -1);
      }
      lines[lines.length - 1] = last + '…';
    }

    return lines;
  }

  function make(track, index) {
    var size = 880;
    var canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    var ctx = canvas.getContext('2d');

    var seed = hashString((track.name || '') + '|' + (track.artist || ''));
    var rnd = mulberry32(seed);
    var pal = track.pal || paletteFromSeed(seed);
    var c1 = pal[0];
    var c2 = pal[1];
    var accent = track.accent || '#f0e2c6';

    // 背景
    ctx.fillStyle = c2;
    ctx.fillRect(0, 0, size, size);

    var bg = ctx.createLinearGradient(0, 0, size * 0.92, size);
    bg.addColorStop(0, c1);
    bg.addColorStop(0.52, mix(c1, c2, 0.55));
    bg.addColorStop(1, c2);
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, size, size);

    // 顶部高光
    var glow = ctx.createRadialGradient(size * 0.18, size * 0.04, 0, size * 0.18, size * 0.04, size * 1.05);
    glow.addColorStop(0, 'rgba(255,255,255,0.20)');
    glow.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, size, size);

    // 图形动机
    drawMotif(ctx, size, track.motif || 'rings', accent, rnd);

    // 暗角
    var vig = ctx.createRadialGradient(size * 0.5, size * 0.46, size * 0.22, size * 0.5, size * 0.5, size * 0.8);
    vig.addColorStop(0, 'rgba(0,0,0,0)');
    vig.addColorStop(1, 'rgba(0,0,0,0.55)');
    ctx.fillStyle = vig;
    ctx.fillRect(0, 0, size, size);

    // 底部渐变（保证文字可读）
    var bottom = ctx.createLinearGradient(0, size * 0.42, 0, size);
    bottom.addColorStop(0, 'rgba(0,0,0,0)');
    bottom.addColorStop(1, 'rgba(0,0,0,0.72)');
    ctx.fillStyle = bottom;
    ctx.fillRect(0, size * 0.42, size, size * 0.58);

    // 顶部标签
    ctx.fillStyle = 'rgba(255,255,255,0.48)';
    ctx.font = '500 17px ' + FONT;
    ctx.textAlign = 'left';
    ctx.fillText('VINYL SHELF', 42, 58);

    ctx.textAlign = 'right';
    ctx.fillText(String((index || 0) + 1).padStart(2, '0'), size - 42, 58);

    // 标题
    var isCJK = /[\u4e00-\u9fff]/.test(track.name || '');
    var titleSize = isCJK ? 96 : 82;
    var maxW = size - 84;

    ctx.textAlign = 'left';
    ctx.fillStyle = 'rgba(255,255,255,0.97)';
    ctx.font = '800 ' + titleSize + 'px ' + FONT;

    var lines = wrapLines(ctx, track.name || 'Untitled', maxW, 2);
    while (lines.length > 1 && ctx.measureText(lines[0]).width > maxW && titleSize > 56) {
      titleSize -= 6;
      ctx.font = '800 ' + titleSize + 'px ' + FONT;
      lines = wrapLines(ctx, track.name || 'Untitled', maxW, 2);
    }

    var lineH = titleSize * 1.06;
    var baseY = size - 180 - (lines.length - 1) * lineH;
    for (var l = 0; l < lines.length; l++) {
      ctx.fillText(lines[l], 42, baseY + l * lineH);
    }

    // 歌手
    ctx.fillStyle = 'rgba(255,255,255,0.62)';
    ctx.font = '500 26px ' + FONT;
    ctx.fillText(track.artist || 'Unknown Artist', 44, size - 128);

    return canvas.toDataURL('image/jpeg', 0.86);
  }

  window.Covers = { make: make };
})();
