/**
 * 札を取ったときの演出（かるたゲーム karuta.html・かるたクイズ kimariji.html と英語版で共通）
 *
 *   FudaFly.take(el, event, { removeClasses: ['correct-pop'] })
 *
 * karuta-taisen-pro の _flyCardEffect と同じ札の飛び方・桜の花びらの形・色・動き（Pixi の代わりに DOM＋Canvas 2D。花びらは大きめ）。
 * 取った札（el）を複製して金色に光らせながら飛ばし、元の札は visibility:hidden で隠す。
 * 飛ぶ向き：①スワイプしたらその向き ②タップだけなら触った点から札の中心へ押し出す向き
 *           ③キーボード操作や札の中心付近のタップは karuta-taisen-pro と同じ（画面内の札の位置から決める）
 */
(function () {
    'use strict';

    // スワイプの向きを取るため、押し始めの位置を記録
    let pointerDown = null;
    document.addEventListener('pointerdown', function (e) {
        pointerDown = { x: e.clientX, y: e.clientY, t: performance.now() };
    }, true);

    const SAKURA = ['#FFB7C5', '#FFD0DA', '#FF8FAB', '#FFC0CB', '#FF69B4', '#FFE4E8', '#DE5B8A', '#FFCDD5', '#F4A7B9', '#FF4D79'];
    const N = 40, DUR = 52;
    const PETAL_SCALE = 1.7;  // pro より大きめに

    function take(el, event, opts) {
        opts = opts || {};
        const rect = el.getBoundingClientRect();
        const cx = rect.left + rect.width / 2;
        const cy = rect.top + rect.height / 2;
        const W = rect.width, H = rect.height;

        // 取った札を複製して飛ばす（元の札は隠す）
        const fly = document.createElement('div');
        Object.assign(fly.style, {
            position: 'fixed', left: rect.left + 'px', top: rect.top + 'px',
            width: W + 'px', height: H + 'px', zIndex: '9998', pointerEvents: 'none',
            transformOrigin: '50% 50%', willChange: 'transform, opacity'
        });
        const clone = el.cloneNode(true);
        (opts.removeClasses || []).forEach(function (c) { clone.classList.remove(c); });
        clone.removeAttribute('id');
        Object.assign(clone.style, {
            position: 'absolute', left: '0', top: '0', width: '100%', height: '100%', margin: '0',
            boxSizing: 'border-box', animation: 'none', opacity: '1', filter: 'none', visibility: 'visible',
            borderColor: '#D4AF37',
            boxShadow: '0 0 0 4px rgba(255,215,0,0.9), 0 0 18px 6px rgba(255,215,0,0.55)'
        });
        clone.disabled = true;
        fly.appendChild(clone);
        document.body.appendChild(fly);
        el.style.visibility = 'hidden';

        // 飛ぶ向き
        let ux = 0, uy = 0;
        const hasPoint = event && event.detail !== 0 && typeof event.clientX === 'number';
        if (hasPoint && pointerDown && performance.now() - pointerDown.t < 1500) {
            const mx = event.clientX - pointerDown.x, my = event.clientY - pointerDown.y;
            if (Math.hypot(mx, my) >= 12) { ux = mx; uy = my; }
        }
        if (!ux && !uy && hasPoint) {
            const px = cx - event.clientX, py = cy - event.clientY;
            if (Math.hypot(px / W, py / H) >= 0.12) { ux = px; uy = py; }
        }
        if (!ux && !uy) {
            ux = (cx < window.innerWidth / 2 ? -1 : 1) * (window.innerWidth * 0.9 + W);
            uy = cy < window.innerHeight / 2 ? -window.innerHeight * 0.55 : window.innerHeight * 0.6;
        }
        const ulen = Math.hypot(ux, uy);
        ux /= ulen; uy /= ulen;
        const FLY_DIST = Math.hypot(window.innerWidth, window.innerHeight) * 0.9 + Math.max(W, H);
        const dirX = ux >= 0 ? 1 : -1;

        // 桜の花びら
        const cv = document.createElement('canvas');
        const dpr = Math.min(window.devicePixelRatio || 1, 2);
        const vw = window.innerWidth, vh = window.innerHeight;
        cv.width = Math.round(vw * dpr); cv.height = Math.round(vh * dpr);
        Object.assign(cv.style, { position: 'fixed', top: '0', left: '0', width: vw + 'px', height: vh + 'px', zIndex: '9999', pointerEvents: 'none' });
        document.body.appendChild(cv);
        const ctx = cv.getContext('2d');

        const petals = [];
        for (let i = 0; i < N; i++) {
            const s = 0.75 + Math.random() * 0.85;
            const angle = (i / N) * Math.PI * 2 + (Math.random() - 0.5) * 0.9;
            const speed = 3 + Math.random() * 10;
            petals.push({
                c: SAKURA[Math.floor(Math.random() * SAKURA.length)],
                a: 0.82 + Math.random() * 0.18,
                pw: 11 * s * PETAL_SCALE, ph: 18 * s * PETAL_SCALE,
                vx: Math.cos(angle) * speed,
                vy: Math.sin(angle) * speed - 2.5,
                flutter: 0.6 + Math.random() * 1.2,
                fp: Math.random() * Math.PI * 2,
                rotSpeed: (Math.random() - 0.5) * 0.12,
                x: cx + (Math.random() - 0.5) * W,
                y: cy + (Math.random() - 0.5) * H,
                rot: Math.random() * Math.PI * 2
            });
        }

        function draw() {
            ctx.setTransform(1, 0, 0, 1, 0, 0);
            ctx.clearRect(0, 0, cv.width, cv.height);
            petals.forEach(function (p) {
                if (p.a <= 0) return;
                const pw = p.pw, ph = p.ph;
                ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
                ctx.translate(p.x, p.y);
                ctx.rotate(p.rot);
                ctx.globalAlpha = Math.max(0, p.a);
                ctx.fillStyle = p.c;
                ctx.beginPath();
                ctx.moveTo(0, ph / 2);
                ctx.bezierCurveTo(pw / 2, ph / 4, pw / 2, -ph / 8, 1.8 * PETAL_SCALE, -ph / 2 + 3.5 * PETAL_SCALE);
                ctx.quadraticCurveTo(0, -ph / 2 - 2 * PETAL_SCALE, -1.8 * PETAL_SCALE, -ph / 2 + 3.5 * PETAL_SCALE);
                ctx.bezierCurveTo(-pw / 2, -ph / 8, -pw / 2, ph / 4, 0, ph / 2);
                ctx.fill();
                ctx.globalAlpha = Math.max(0, p.a) * 0.18;
                ctx.fillStyle = '#FFFFFF';
                ctx.beginPath();
                ctx.ellipse(pw * 0.08, -ph * 0.05, pw * 0.18, ph * 0.32, 0, 0, Math.PI * 2);
                ctx.fill();
            });
            ctx.globalAlpha = 1;
        }

        // 60fps 換算のフレームで進める（端末の描画頻度に左右されない）
        let frame = 0;
        const t0 = performance.now();
        function step(now) {
            const target = Math.min(DUR, Math.floor((now - t0) / (1000 / 60)) + 1);
            while (frame < target) {
                frame++;
                petals.forEach(function (p) {
                    p.x += p.vx + Math.sin(frame * 0.12 + p.fp) * p.flutter;
                    p.y += p.vy;
                    p.vy += 0.18;
                    p.vx *= 0.98;
                    p.a -= 0.018;
                    p.rot += p.rotSpeed;
                });
            }
            draw();
            const t = Math.min(frame / DUR, 1);
            const et = 1 - Math.pow(1 - t, 2);
            const arc = 60 * Math.sin(t * Math.PI) * dirX;  // 進む向きに対して少し弧を描く
            const dx = ux * FLY_DIST * et - uy * arc;
            const dy = uy * FLY_DIST * et + ux * arc;
            fly.style.transform = 'translate(' + dx + 'px, ' + dy + 'px) rotate(' + (dirX * t * 900) + 'deg) scale(' + (1 + 0.35 * Math.sin(t * Math.PI)) + ')';
            fly.style.opacity = t < 0.55 ? 1 : 1 - (t - 0.55) / 0.45;
            if (frame >= DUR) { cv.remove(); fly.remove(); return; }
            requestAnimationFrame(step);
        }
        draw();
        requestAnimationFrame(step);
    }

    window.FudaFly = { take: take };
})();
