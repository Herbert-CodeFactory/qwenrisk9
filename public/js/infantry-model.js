/* A small locally rendered isometric infantry miniature, built from cuboid meshes. */
(function (root, factory) {
  const model = factory();
  if (typeof module === 'object' && module.exports) module.exports = model;
  else root.InfantryModel = model;
})(typeof globalThis === 'object' ? globalThis : this, function () {
  'use strict';

  function drawInfantry(ctx, x, y, scale) {
    const faces = [];
    function box(cx, depth, bottom, width, length, height, colors) {
      const x0 = cx - width / 2, x1 = cx + width / 2;
      const z0 = depth - length / 2, z1 = depth + length / 2;
      const y0 = bottom, y1 = bottom + height;
      const vertices = [[x0,z0,y0],[x1,z0,y0],[x1,z1,y0],[x0,z1,y0],
                        [x0,z0,y1],[x1,z0,y1],[x1,z1,y1],[x0,z1,y1]];
      for (const [indices, color] of [[[0,1,5,4],colors[0]], [[1,2,6,5],colors[1]], [[4,5,6,7],colors[2]]]) {
        faces.push({ points: indices.map(i => vertices[i]), color, depth: indices.reduce((sum, i) => sum + vertices[i][1] - vertices[i][0], 0) / 4 });
      }
    }
    const uniform = ['#647b4a', '#405333', '#879862'];
    const boots = ['#343b32', '#252e27', '#596251'];
    const skin = ['#c5a17b', '#a88160', '#dec09a'];
    box(-3,0,0,4,5,12,boots); box(3,0,0,4,5,12,boots);
    box(0,0,12,11,6,14,uniform);
    box(-7,0,12,3,5,12,uniform); box(7,0,12,3,5,12,uniform);
    box(0,0,26,7,6,7,skin); box(0,0,32,9,8,3,uniform);
    box(9,1,10,2,2,19,boots);
    faces.sort((a,b) => a.depth - b.depth);
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(scale, scale);
    for (const face of faces) {
      ctx.beginPath();
      face.points.forEach(([px, pz, py], i) => {
        const sx = (px + pz) * 0.87;
        const sy = (pz - px) * 0.35 - py;
        if (i === 0) ctx.moveTo(sx, sy); else ctx.lineTo(sx, sy);
      });
      ctx.closePath();
      ctx.fillStyle = face.color;
      ctx.fill();
    }
    ctx.restore();
  }
  return { drawInfantry };
});
