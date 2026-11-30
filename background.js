// Fundo animado do Jornada RPG: poeira estelar que sobe devagar e cintila.
// Parte das estrelas usa a cor do elemento ativo (variável CSS --ac, definida em app.js).
// Leve de propósito: pausa com a aba escondida, menos estrelas no telemóvel/celular
// e fica parado para quem pede menos movimento no sistema.
(function () {
    const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const canvas = document.createElement('canvas');
    canvas.id = 'bg-stars';
    canvas.setAttribute('aria-hidden', 'true');
    document.body.prepend(canvas);
    const ctx = canvas.getContext('2d');

    let width = 0, height = 0, stars = [], rafId = null;
    let accent = '#ffffff';

    function readAccent() {
        accent = getComputedStyle(document.documentElement).getPropertyValue('--ac').trim() || '#ffffff';
    }
    readAccent();
    // app.js troca --ac no <html> quando o elemento muda.
    new MutationObserver(readAccent).observe(document.documentElement, { attributes: true, attributeFilter: ['style'] });

    function makeStar(randomY) {
        const big = Math.random() < 0.06;
        return {
            x: Math.random() * width,
            y: randomY ? Math.random() * height : height + 4,
            r: big ? 1.5 + Math.random() * 1.0 : 0.4 + Math.random() * 1.0,
            phase: Math.random() * Math.PI * 2,
            speed: 0.4 + Math.random() * 1.4,
            vy: -(0.015 + Math.random() * 0.07),
            vx: (Math.random() - 0.5) * 0.03,
            colored: big || Math.random() < 0.3,
            big
        };
    }

    function resize() {
        const dpr = Math.min(window.devicePixelRatio || 1, 2);
        width = window.innerWidth;
        height = window.innerHeight;
        canvas.width = Math.round(width * dpr);
        canvas.height = Math.round(height * dpr);
        canvas.style.width = width + 'px';
        canvas.style.height = height + 'px';
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        // ~1 estrela por 5000 px² (menos em ecrãs pequenos), com teto para não pesar.
        const count = Math.min(340, Math.round((width * height) / 5000));
        stars = Array.from({ length: count }, () => makeStar(true));
        if (reduceMotion) draw(0);
    }

    function draw(time) {
        ctx.clearRect(0, 0, width, height);
        for (const s of stars) {
            if (!reduceMotion) {
                s.x += s.vx;
                s.y += s.vy;
                if (s.y < -4) Object.assign(s, makeStar(false));
                if (s.x < -4) s.x = width + 4;
                if (s.x > width + 4) s.x = -4;
            }
            const twinkle = 0.5 + 0.5 * Math.sin(time * 0.001 * s.speed + s.phase);
            ctx.globalAlpha = (s.big ? 0.45 : 0.3) + (s.big ? 0.5 : 0.6) * twinkle;
            ctx.fillStyle = s.colored ? accent : '#f4f4f0';
            if (s.big) {
                ctx.shadowColor = accent;
                ctx.shadowBlur = 8;
            }
            ctx.beginPath();
            ctx.arc(s.x, s.y, s.r, 0, Math.PI * 2);
            ctx.fill();
            if (s.big) ctx.shadowBlur = 0;
        }
        ctx.globalAlpha = 1;
    }

    function loop(time) {
        draw(time);
        rafId = requestAnimationFrame(loop);
    }

    function start() {
        if (reduceMotion || rafId !== null) return;
        rafId = requestAnimationFrame(loop);
    }

    function stop() {
        if (rafId !== null) cancelAnimationFrame(rafId);
        rafId = null;
    }

    window.addEventListener('resize', resize);
    document.addEventListener('visibilitychange', () => (document.hidden ? stop() : start()));
    resize();
    start();
})();
