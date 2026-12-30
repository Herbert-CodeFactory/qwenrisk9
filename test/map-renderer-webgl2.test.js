function createMapRenderer(...args) {
  return require('../public/js/map-renderer-webgl2').createMapRenderer(...args);
}

function createMapCameraController(...args) {
  return require('../public/js/map-renderer-webgl2').createMapCameraController(...args);
}

function fakeGL() {
  const calls = [];
  const gl = {
    calls,
    VERTEX_SHADER: 0x8b31, FRAGMENT_SHADER: 0x8b30, COMPILE_STATUS: 0x8b81,
    LINK_STATUS: 0x8b82, ARRAY_BUFFER: 0x8892, STATIC_DRAW: 0x88e4,
    FLOAT: 0x1406, TRIANGLES: 0x0004, COLOR_BUFFER_BIT: 0x4000,
    BLEND: 0x0be2, SRC_ALPHA: 0x0302, ONE_MINUS_SRC_ALPHA: 0x0303,
    createShader: jest.fn(type => ({ type })), shaderSource: jest.fn(), compileShader: jest.fn(),
    getShaderParameter: jest.fn(() => true), getShaderInfoLog: jest.fn(() => ''), deleteShader: jest.fn(),
    createProgram: jest.fn(() => ({})), attachShader: jest.fn(), linkProgram: jest.fn(),
    getProgramParameter: jest.fn(() => true), getProgramInfoLog: jest.fn(() => ''), deleteProgram: jest.fn(),
    getAttribLocation: jest.fn(() => 0), getUniformLocation: jest.fn((program, name) => name),
    createBuffer: jest.fn(() => ({})), bindBuffer: jest.fn(), bufferData: jest.fn(), deleteBuffer: jest.fn(),
    enable: jest.fn(), blendFunc: jest.fn(), viewport: jest.fn((...args) => calls.push(['viewport', ...args])),
    clearColor: jest.fn(), clear: jest.fn(), useProgram: jest.fn(), uniform2f: jest.fn(),
    uniform1f: jest.fn(), uniform4fv: jest.fn(), enableVertexAttribArray: jest.fn(),
    vertexAttribPointer: jest.fn(), drawArrays: jest.fn((...args) => calls.push(['drawArrays', ...args]))
  };
  return gl;
}

function canvasFor(gl) {
  const listeners = {};
  return {
    width: 0, height: 0, listeners,
    getContext: jest.fn(type => type === 'webgl2' ? gl : null),
    addEventListener: jest.fn((type, callback) => { listeners[type] = callback; }),
    removeEventListener: jest.fn(type => { delete listeners[type]; })
  };
}

function cameraTarget() {
  const listeners = {};
  return {
    listeners,
    addEventListener: jest.fn((type, callback) => { listeners[type] = callback; }),
    removeEventListener: jest.fn(type => { delete listeners[type]; }),
    getBoundingClientRect: () => ({ left: 10, top: 20, width: 400, height: 225 }),
    setPointerCapture: jest.fn(),
    releasePointerCapture: jest.fn()
  };
}

test('exports a WebGL2 renderer factory', () => {
  expect(() => require('../public/js/map-renderer-webgl2')).not.toThrow();
  expect(typeof require('../public/js/map-renderer-webgl2').createMapRenderer).toBe('function');
});

test('exports a camera controller factory', () => {
  expect(typeof require('../public/js/map-renderer-webgl2').createMapCameraController).toBe('function');
});

test('resets the logical camera and pans by CSS-to-logical pointer movement', () => {
  const target = cameraTarget();
  const camera = { width: 800, height: 450, x: 0, y: 0, scale: 1 };
  const onChange = jest.fn();
  const controller = createMapCameraController(target, camera, { initialScale: 1.95, onChange });

  controller.reset();
  target.listeners.pointerdown({ button: 0, pointerId: 7, clientX: 110, clientY: 70, preventDefault: jest.fn() });
  target.listeners.pointermove({ pointerId: 7, clientX: 130, clientY: 85, preventDefault: jest.fn() });
  target.listeners.pointerup({ pointerId: 7 });

  expect(camera).toEqual({ width: 800, height: 450, x: -340, y: -183.75, scale: 1.95 });
  expect(target.setPointerCapture).toHaveBeenCalledWith(7);
  expect(onChange).toHaveBeenCalledTimes(2);
  controller.dispose();
});

test('zooms around the pointer without moving its world coordinate', () => {
  const target = cameraTarget();
  const camera = { width: 800, height: 450, x: -380, y: -213.75, scale: 1.95 };
  const controller = createMapCameraController(target, camera);
  const point = { x: 200, y: 100 };
  const world = { x: (point.x - camera.x) / camera.scale, y: (point.y - camera.y) / camera.scale };
  const preventDefault = jest.fn();
  const wheel = target.listeners.wheel;

  expect(wheel).toEqual(expect.any(Function));
  wheel({ clientX: 110, clientY: 70, deltaY: -100, preventDefault });

  expect(preventDefault).toHaveBeenCalledTimes(1);
  expect(camera.scale).toBeGreaterThan(1.95);
  expect((point.x - camera.x) / camera.scale).toBeCloseTo(world.x, 10);
  expect((point.y - camera.y) / camera.scale).toBeCloseTo(world.y, 10);
  controller.dispose();
});

test('creates a WebGL2 renderer and draws uploaded triangles using the shared logical camera', () => {
  const gl = fakeGL();
  const canvas = canvasFor(gl);
  const renderer = createMapRenderer(canvas);
  const size = renderer.resize(400, 225, 2);
  renderer.setGeometry(new Float32Array([0, 0, 20, 0, 0, 20]));
  renderer.render({ width: 800, height: 450, x: -200, y: -100, scale: 1.95 }, [0.2, 0.3, 0.4, 1]);

  expect(canvas.getContext).toHaveBeenCalledWith('webgl2', expect.objectContaining({ alpha: false }));
  expect(size).toEqual({ width: 800, height: 450 });
  expect(canvas.width).toBe(800);
  expect(canvas.height).toBe(450);
  expect(gl.viewport).toHaveBeenCalledWith(0, 0, 800, 450);
  expect(gl.bufferData).toHaveBeenCalledWith(gl.ARRAY_BUFFER, expect.any(Float32Array), gl.STATIC_DRAW);
  expect(gl.uniform2f).toHaveBeenCalledWith('u_resolution', 800, 450);
  expect(gl.uniform2f).toHaveBeenCalledWith('u_offset', -200, -100);
  expect(gl.uniform1f).toHaveBeenCalledWith('u_scale', 1.95);
  expect(gl.drawArrays).toHaveBeenCalledWith(gl.TRIANGLES, 0, 3);
});

test('rejects invalid triangle geometry instead of uploading corrupt GPU buffers', () => {
  const renderer = createMapRenderer(canvasFor(fakeGL()));
  expect(() => renderer.setGeometry([0, 0, 1, 0])).toThrow('at least one complete triangle');
  expect(() => renderer.setGeometry([0, 0, 1, 0, NaN, 1])).toThrow('finite coordinates');
});

test('fails clearly when WebGL2 is unavailable', () => {
  expect(() => createMapRenderer({ getContext: () => null })).toThrow('WebGL2 is unavailable');
});

test('rebuilds GPU resources and redraws cached geometry after context restoration', () => {
  const gl = fakeGL();
  const canvas = canvasFor(gl);
  const renderer = createMapRenderer(canvas);
  renderer.setGeometry(new Float32Array([0, 0, 20, 0, 0, 20]));
  const camera = { width: 800, height: 450, x: 0, y: 0, scale: 1.95 };
  renderer.render(camera, [0.2, 0.3, 0.4, 1]);

  const preventDefault = jest.fn();
  canvas.listeners.webglcontextlost({ preventDefault });
  expect(preventDefault).toHaveBeenCalledTimes(1);
  expect(renderer.render(camera, [0.2, 0.3, 0.4, 1])).toBe(false);
  canvas.listeners.webglcontextrestored();

  expect(gl.createBuffer).toHaveBeenCalledTimes(2);
  expect(gl.bufferData).toHaveBeenCalledTimes(2);
  expect(gl.drawArrays).toHaveBeenCalledTimes(2);
});

test('releases owned resources and rejects rendering after disposal', () => {
  const gl = fakeGL();
  const canvas = canvasFor(gl);
  const renderer = createMapRenderer(canvas);
  renderer.dispose();
  expect(gl.deleteBuffer).toHaveBeenCalledTimes(1);
  expect(gl.deleteProgram).toHaveBeenCalledTimes(1);
  expect(canvas.removeEventListener).toHaveBeenCalledTimes(2);
  expect(() => renderer.render({ width: 800, height: 450, x: 0, y: 0, scale: 1 }, [1, 1, 1, 1]))
    .toThrow('Renderer has been disposed');
});
