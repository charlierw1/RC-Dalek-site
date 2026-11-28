(() => {
    const canvas = document.querySelector('.hero-background');
    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
    let gl;
    let program;
    let resolution;
    let phase;
    let frame = null;
    let lastTime = null;
    let elapsed = 0;

    const vertexSource = `
        attribute vec2 position;
        void main() {
            gl_Position = vec4(position, 0.0, 1.0);
        }
    `;

    const fragmentSource = `
        precision PRECISION float;
        uniform vec2 resolution;
        uniform vec2 phase;

        vec3 gradient(vec3 cell) {
            vec3 p = vec3(dot(cell, vec3(127.1, 311.7, 74.7)),
                dot(cell, vec3(269.5, 183.3, 246.1)), dot(cell, vec3(113.5, 271.9, 124.6)));
            return normalize(fract(sin(p) * 43758.5453) - 0.5);
        }

        float simplex(vec3 p) {
            vec3 cell = floor(p + dot(p, vec3(1.0 / 3.0)));
            vec3 x = p - cell + dot(cell, vec3(1.0 / 6.0));
            vec3 order = step(x.yzx, x.xyz);
            vec3 inverse = 1.0 - order;
            vec3 first = min(order, inverse.zxy);
            vec3 second = max(order, inverse.zxy);
            vec3 x1 = x - first + 1.0 / 6.0;
            vec3 x2 = x - second + 1.0 / 3.0;
            vec3 x3 = x - 0.5;
            vec4 weight = max(0.6 - vec4(dot(x, x), dot(x1, x1),
                dot(x2, x2), dot(x3, x3)), 0.0);
            weight *= weight;
            weight *= weight;
            return 32.0 * dot(weight, vec4(
                dot(gradient(cell), x),
                dot(gradient(cell + first), x1),
                dot(gradient(cell + second), x2),
                dot(gradient(cell + 1.0), x3)
            ));
        }

        void main() {
            vec2 uv = gl_FragCoord.xy / resolution;
            vec2 p = (gl_FragCoord.xy - 0.5 * resolution) / min(resolution.x, resolution.y);
            vec3 drift = vec3(phase * 0.45, phase.x * 0.25);
            vec3 domain = vec3(p * vec2(2.0, 1.5), 1.3) + drift;
            vec2 warp = vec2(simplex(domain), simplex(domain + vec3(7.1, 3.4, 5.2)));
            vec3 warped = domain + vec3(warp * 0.9, 0.0);
            float clouds = simplex(warped) * 0.65 + simplex(warped * 2.0 + 4.0) * 0.25;
            float fire = smoothstep(-0.45, 0.65, clouds + 0.35 - abs(p.x) * 0.15);
            float glow = smoothstep(0.35, 0.85, fire);
            vec3 color = mix(vec3(0.035, 0.018, 0.035), vec3(0.32, 0.025, 0.025), fire);
            color = mix(color, vec3(0.60, 0.15, 0.025), glow * 0.85);
            color = mix(color, vec3(1.0, 0.7, 0.05), smoothstep(0.1, 0.4, clouds));
            color *= 0.85 + 0.15 * (1.0 - abs(uv.y - 0.5) * 2.0);

            float grain = fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453);
            color += (grain - 0.5) * 0.03;
            gl_FragColor = vec4(color, 1.0);
        }
    `;

    function compileShader(type, source) {
        const shader = gl.createShader(type);
        if (!shader) {
            console.error('Unable to create hero shader.');
            return null;
        }
        gl.shaderSource(shader, source);
        gl.compileShader(shader);
        if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
            console.error('Unable to compile hero shader:', gl.getShaderInfoLog(shader));
            gl.deleteShader(shader);
            return null;
        }
        return shader;
    }

    function setup() {
        const precision = gl.getShaderPrecisionFormat(gl.FRAGMENT_SHADER, gl.HIGH_FLOAT).precision
            ? 'highp' : 'mediump';
        const vertex = compileShader(gl.VERTEX_SHADER, vertexSource);
        const fragment = compileShader(gl.FRAGMENT_SHADER, fragmentSource.replace('PRECISION', precision));
        if (!vertex || !fragment) {
            if (vertex) gl.deleteShader(vertex);
            if (fragment) gl.deleteShader(fragment);
            return false;
        }
        program = gl.createProgram();
        if (!program) {
            console.error('Unable to create hero background program.');
            gl.deleteShader(vertex);
            gl.deleteShader(fragment);
            return false;
        }
        gl.attachShader(program, vertex);
        gl.attachShader(program, fragment);
        gl.linkProgram(program);
        gl.deleteShader(vertex);
        gl.deleteShader(fragment);
        if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
            console.error('Unable to link hero background program:', gl.getProgramInfoLog(program));
            gl.deleteProgram(program);
            return false;
        }
        const buffer = gl.createBuffer();
        if (!buffer) {
            console.error('Unable to create hero background buffer.');
            gl.deleteProgram(program);
            return false;
        }
        gl.useProgram(program);
        gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
        gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
        const position = gl.getAttribLocation(program, 'position');
        gl.enableVertexAttribArray(position);
        gl.vertexAttribPointer(position, 2, gl.FLOAT, false, 0, 0);
        resolution = gl.getUniformLocation(program, 'resolution');
        phase = gl.getUniformLocation(program, 'phase');
        return true;
    }

    function stop() {
        if (frame !== null) cancelAnimationFrame(frame);
        frame = null;
        lastTime = null;
    }

    function render(time) {
        frame = null;
        if (document.hidden || gl.isContextLost()) return;
        if (!reducedMotion.matches && lastTime !== null) elapsed += time - lastTime;
        lastTime = reducedMotion.matches ? null : time;

        const bounds = canvas.getBoundingClientRect();
        const ratio = Math.min(window.devicePixelRatio || 1, 2);
        const width = Math.max(1, Math.round(bounds.width * ratio));
        const height = Math.max(1, Math.round(bounds.height * ratio));
        if (canvas.width !== width || canvas.height !== height) {
            canvas.width = width;
            canvas.height = height;
        }
        const angle = (elapsed % 60000) * Math.PI * 2 / 60000;
        gl.viewport(0, 0, width, height);
        gl.uniform2f(resolution, width, height);
        gl.uniform2f(phase, Math.cos(angle), Math.sin(angle));
        gl.drawArrays(gl.TRIANGLES, 0, 3);
        canvas.classList.add('is-ready');
        if (!reducedMotion.matches) frame = requestAnimationFrame(render);
    }

    function schedule() {
        if (!document.hidden && !gl.isContextLost() && frame === null) {
            frame = requestAnimationFrame(render);
        }
    }

    function start() {
        gl = canvas.getContext('webgl', { alpha: false, antialias: false });
        if (!gl) {
            console.warn('WebGL is unavailable; using the static hero background.');
            return;
        }
        if (!setup()) return;
        canvas.addEventListener('webglcontextlost', event => {
            event.preventDefault();
            stop();
            canvas.classList.remove('is-ready');
            console.warn('Hero background WebGL context lost; using the static background.');
        });
        canvas.addEventListener('webglcontextrestored', () => {
            if (setup()) schedule();
        });
        document.addEventListener('visibilitychange', () => {
            if (document.hidden) stop();
            else schedule();
        });
        reducedMotion.addEventListener('change', () => {
            stop();
            schedule();
        });
        window.addEventListener('resize', schedule);
        new ResizeObserver(schedule).observe(canvas);
        schedule();
    }

    requestAnimationFrame(() => requestAnimationFrame(start));
})();
