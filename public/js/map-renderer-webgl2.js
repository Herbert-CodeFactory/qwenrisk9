/* Minimal WebGL2 triangle renderer; camera state uses MapViewport's logical units. */
(function (root, factory) {
  const viewportApi = root && root.MapViewport
    ? root.MapViewport
    : (typeof require === 'function' ? require('./map-viewport') : null);
  const api = factory(viewportApi);
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (root) root.MapRendererWebGL2 = api;
})(typeof window !== 'undefined' ? window : null, function (MapViewport) {
  const VERTEX_SHADER = `#version 300 es
in vec2 a_position;
uniform vec2 u_resolution;
uniform vec2 u_offset;
uniform float u_scale;
void main() {
  vec2 screen = a_position * u_scale + u_offset;
  vec2 clip = vec2((screen.x / u_resolution.x) * 2.0 - 1.0,
                   1.0 - (screen.y / u_resolution.y) * 2.0);
  gl_Position = vec4(clip, 0.0, 1.0);
}`;

  const FRAGMENT_SHADER = `#version 300 es
precision mediump float;
uniform vec4 u_color;
out vec4 outColor;
void main() {
  outColor = u_color;
}`;

  function fail(message) {
    throw new Error(message);
  }

  function finiteNumber(value, label) {
    if (!Number.isFinite(value)) fail(`${label} must be finite`);
  }

  function createMapRenderer(canvas) {
    if (!canvas || typeof canvas.getContext !== 'function') {
      fail('A canvas with getContext() is required');
    }
    const gl = canvas.getContext('webgl2', {
      alpha: false,
      antialias: true,
      preserveDrawingBuffer: false
    });
    if (!gl) fail('WebGL2 is unavailable');

    let resources = null;
    let geometry = null;
    let vertexCount = 0;
    let contextLost = false;
    let disposed = false;
    let lastRender = null;

    function compileShader(type, source, label) {
      const shader = gl.createShader(type);
      if (!shader) fail(`Could not create ${label} shader`);
      gl.shaderSource(shader, source);
      gl.compileShader(shader);
      if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
        const info = gl.getShaderInfoLog(shader) || 'unknown shader error';
        gl.deleteShader(shader);
        fail(`Could not compile ${label} shader: ${info}`);
      }
      return shader;
    }

    function initializeResources() {
      const vertexShader = compileShader(gl.VERTEX_SHADER, VERTEX_SHADER, 'vertex');
      let fragmentShader;
      try {
        fragmentShader = compileShader(gl.FRAGMENT_SHADER, FRAGMENT_SHADER, 'fragment');
      } catch (error) {
        gl.deleteShader(vertexShader);
        throw error;
      }
      const program = gl.createProgram();
      if (!program) {
        gl.deleteShader(vertexShader);
        gl.deleteShader(fragmentShader);
        fail('Could not create WebGL program');
      }
      gl.attachShader(program, vertexShader);
      gl.attachShader(program, fragmentShader);
      gl.linkProgram(program);
      gl.deleteShader(vertexShader);
      gl.deleteShader(fragmentShader);
      if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
        const info = gl.getProgramInfoLog(program) || 'unknown program error';
        gl.deleteProgram(program);
        fail(`Could not link WebGL program: ${info}`);
      }

      const position = gl.getAttribLocation(program, 'a_position');
      const resolution = gl.getUniformLocation(program, 'u_resolution');
      const offset = gl.getUniformLocation(program, 'u_offset');
      const scale = gl.getUniformLocation(program, 'u_scale');
      const color = gl.getUniformLocation(program, 'u_color');
      if (position < 0 || resolution === null || offset === null || scale === null || color === null) {
        gl.deleteProgram(program);
        fail('WebGL program is missing a required attribute or uniform');
      }
      const buffer = gl.createBuffer();
      if (!buffer) {
        gl.deleteProgram(program);
        fail('Could not create WebGL geometry buffer');
      }

      gl.enable(gl.BLEND);
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
      resources = { program, buffer, position, resolution, offset, scale, color };
      applyViewport();
    }

    function applyViewport() {
      if (!contextLost && !disposed && resources) {
        gl.viewport(0, 0, canvas.width, canvas.height);
      }
    }

    function uploadGeometry() {
      if (geometry && resources && !contextLost && !disposed) {
        gl.bindBuffer(gl.ARRAY_BUFFER, resources.buffer);
        gl.bufferData(gl.ARRAY_BUFFER, geometry, gl.STATIC_DRAW);
      }
    }

    function assertLive() {
      if (disposed) fail('Renderer has been disposed');
    }

    function onContextLost(event) {
      if (event && typeof event.preventDefault === 'function') event.preventDefault();
      contextLost = true;
      resources = null;
    }

    function onContextRestored() {
      if (disposed) return;
      contextLost = false;
      initializeResources();
      uploadGeometry();
      if (lastRender) render(lastRender.camera, lastRender.color);
    }

    initializeResources();
    canvas.addEventListener('webglcontextlost', onContextLost);
    canvas.addEventListener('webglcontextrestored', onContextRestored);

    function render(camera, rgba = [0.2, 0.3, 0.4, 1]) {
      assertLive();
      if (!camera || typeof camera !== 'object') fail('A logical camera is required');
      finiteNumber(camera.width, 'Camera width');
      finiteNumber(camera.height, 'Camera height');
      finiteNumber(camera.x, 'Camera x offset');
      finiteNumber(camera.y, 'Camera y offset');
      finiteNumber(camera.scale, 'Camera scale');
      if (camera.width <= 0 || camera.height <= 0 || camera.scale <= 0) {
        fail('Camera dimensions and scale must be positive');
      }
      if (!Array.isArray(rgba) && !(rgba instanceof Float32Array)) {
        fail('Color must contain four finite RGBA components');
      }
      if (rgba.length !== 4 || Array.from(rgba).some(value => !Number.isFinite(value))) {
        fail('Color must contain four finite RGBA components');
      }
      const color = Array.from(rgba);
      lastRender = {
        camera: { width: camera.width, height: camera.height, x: camera.x, y: camera.y, scale: camera.scale },
        color
      };
      if (contextLost) return false;

      gl.useProgram(resources.program);
      gl.bindBuffer(gl.ARRAY_BUFFER, resources.buffer);
      gl.enableVertexAttribArray(resources.position);
      gl.vertexAttribPointer(resources.position, 2, gl.FLOAT, false, 0, 0);
      gl.uniform2f(resources.resolution, camera.width, camera.height);
      gl.uniform2f(resources.offset, camera.x, camera.y);
      gl.uniform1f(resources.scale, camera.scale);
      gl.uniform4fv(resources.color, color);
      gl.clearColor(0, 0, 0, 1);
      gl.clear(gl.COLOR_BUFFER_BIT);
      if (vertexCount) gl.drawArrays(gl.TRIANGLES, 0, vertexCount);
      return true;
    }

    return {
      resize(width, height, pixelRatio = 1) {
        assertLive();
        finiteNumber(width, 'Canvas width');
        finiteNumber(height, 'Canvas height');
        const size = MapViewport && typeof MapViewport.backingSize === 'function'
          ? MapViewport.backingSize(width, height, pixelRatio)
          : {
              width: Math.max(1, Math.round(width * Math.max(1, Math.min(2, pixelRatio || 1)))),
              height: Math.max(1, Math.round(height * Math.max(1, Math.min(2, pixelRatio || 1))))
            };
        if (canvas.width !== size.width) canvas.width = size.width;
        if (canvas.height !== size.height) canvas.height = size.height;
        applyViewport();
        return size;
      },

      setGeometry(coordinates) {
        assertLive();
        if (!coordinates || typeof coordinates[Symbol.iterator] !== 'function') {
          fail('Geometry must be an iterable of triangle coordinates');
        }
        const values = Array.from(coordinates);
        if (values.length < 6 || values.length % 6 !== 0) {
          fail('Geometry must contain at least one complete triangle');
        }
        for (const value of values) {
          if (!Number.isFinite(value)) fail('Geometry must contain only finite coordinates');
        }
        const nextGeometry = new Float32Array(values);
        for (const value of nextGeometry) {
          if (!Number.isFinite(value)) fail('Geometry must contain finite coordinates representable as float32');
        }
        geometry = nextGeometry;
        vertexCount = geometry.length / 2;
        uploadGeometry();
        return vertexCount;
      },

      render,

      dispose() {
        if (disposed) return;
        canvas.removeEventListener('webglcontextlost', onContextLost);
        canvas.removeEventListener('webglcontextrestored', onContextRestored);
        if (!contextLost && resources) {
          gl.deleteBuffer(resources.buffer);
          gl.deleteProgram(resources.program);
        }
        resources = null;
        geometry = null;
        vertexCount = 0;
        lastRender = null;
        disposed = true;
      }
    };
  }

  function createMapCameraController(target, camera, options = {}) {
    if (!target || typeof target.addEventListener !== 'function' ||
        typeof target.removeEventListener !== 'function' ||
        typeof target.getBoundingClientRect !== 'function') {
      fail('A pointer event target with a bounding client rect is required');
    }
    if (!MapViewport || typeof MapViewport.clientToCanvas !== 'function' ||
        typeof MapViewport.panBy !== 'function' || typeof MapViewport.zoomAt !== 'function') {
      fail('MapViewport camera helpers are unavailable');
    }
    if (!camera || typeof camera !== 'object') fail('A logical camera is required');
    finiteNumber(camera.width, 'Camera width');
    finiteNumber(camera.height, 'Camera height');
    if (camera.width <= 0 || camera.height <= 0) fail('Camera dimensions must be positive');

    const initialScale = options.initialScale === undefined ? 1.95 : options.initialScale;
    if (!Number.isFinite(initialScale) || initialScale <= 0) fail('Initial camera scale must be positive');
    const onChange = typeof options.onChange === 'function' ? options.onChange : () => {};
    const wheelOptions = { passive: false };
    let activePointerId = null;
    let lastPoint = null;
    let disposed = false;

    function pointFromEvent(event) {
      const rect = target.getBoundingClientRect();
      if (!rect || !Number.isFinite(rect.width) || !Number.isFinite(rect.height) ||
          rect.width <= 0 || rect.height <= 0) return null;
      return MapViewport.clientToCanvas(event.clientX, event.clientY, rect, camera.width, camera.height);
    }

    function pointerId(event) {
      return Number.isFinite(event.pointerId) ? event.pointerId : 1;
    }

    function onPointerDown(event) {
      if (disposed || activePointerId !== null || (event.button !== undefined && event.button !== 0)) return;
      const point = pointFromEvent(event);
      if (!point) return;
      activePointerId = pointerId(event);
      lastPoint = point;
      if (typeof target.setPointerCapture === 'function') target.setPointerCapture(activePointerId);
      if (typeof event.preventDefault === 'function') event.preventDefault();
    }

    function onPointerMove(event) {
      if (disposed || activePointerId === null || pointerId(event) !== activePointerId) return;
      const point = pointFromEvent(event);
      if (!point) return;
      const dx = point.x - lastPoint.x;
      const dy = point.y - lastPoint.y;
      lastPoint = point;
      if (!dx && !dy) return;
      MapViewport.panBy(camera, dx, dy);
      onChange(camera, 'pan');
    }

    function finishPointer(event) {
      if (activePointerId === null || pointerId(event) !== activePointerId) return;
      const id = activePointerId;
      activePointerId = null;
      lastPoint = null;
      if (typeof target.releasePointerCapture === 'function') {
        try { target.releasePointerCapture(id); } catch (_) { /* Capture may already have been released. */ }
      }
    }


    function onWheel(event) {
      if (disposed || !Number.isFinite(event.deltaY) || event.deltaY === 0) return;
      const point = pointFromEvent(event);
      if (!point) return;
      if (typeof event.preventDefault === 'function') event.preventDefault();
      MapViewport.zoomAt(camera, point.x, point.y, Math.exp(-event.deltaY * 0.0015));
      onChange(camera, 'zoom');
    }

    function reset() {
      if (disposed) fail('Camera controller has been disposed');
      if (activePointerId !== null) finishPointer({ pointerId: activePointerId });
      camera.scale = 1;
      camera.x = 0;
      camera.y = 0;
      MapViewport.zoomAt(camera, camera.width / 2, camera.height / 2, initialScale);
      onChange(camera, 'reset');
    }

    function dispose() {
      if (disposed) return;
      if (activePointerId !== null) finishPointer({ pointerId: activePointerId });
      target.removeEventListener('pointerdown', onPointerDown);
      target.removeEventListener('pointermove', onPointerMove);
      target.removeEventListener('pointerup', finishPointer);
      target.removeEventListener('pointercancel', finishPointer);
      target.removeEventListener('wheel', onWheel, wheelOptions);
      disposed = true;
    }

    target.addEventListener('pointerdown', onPointerDown);
    target.addEventListener('pointermove', onPointerMove);
    target.addEventListener('pointerup', finishPointer);
    target.addEventListener('pointercancel', finishPointer);
    target.addEventListener('wheel', onWheel, wheelOptions);
    return { reset, dispose };
  }

  return { createMapRenderer, createMapCameraController };
});
