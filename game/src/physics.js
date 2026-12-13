'use strict';
// ---------------------------------------------------------------------------
// Physics world, materials, joints and helpers (cannon-es)
// ---------------------------------------------------------------------------
const Phys = {
  world: null, mats: {}, anchor: null, h: 1 / 120,

  init(rateHz) {
    this.h = 1 / (rateHz || 120);
    const w = this.world = new CANNON.World({ gravity: new CV3(0, -9.81, 0) });
    w.broadphase = new CANNON.SAPBroadphase(w);
    w.broadphase.useBoundingBoxes = true; // long walls have huge bounding spheres
    w.solver.iterations = 12;
    w.solver.tolerance = 1e-6;
    w.allowSleep = true;
    w.quatNormalizeFast = false;
    w.quatNormalizeSkip = 0;
    w.defaultContactMaterial.friction = 0.45;
    w.defaultContactMaterial.restitution = 0.1;
    w.defaultContactMaterial.contactEquationStiffness = 5e7;
    w.defaultContactMaterial.contactEquationRelaxation = 3;

    const M = this.mats;
    for (const n of ['static', 'human', 'prop', 'bouncy', 'player', 'mat', 'slick', 'tramp', 'limp', 'car'])
      M[n] = new CANNON.Material(n);
    const cm = (a, b, friction, restitution, extra) => {
      const c = new CANNON.ContactMaterial(M[a], M[b], Object.assign({
        friction, restitution, contactEquationStiffness: 5e7, contactEquationRelaxation: 3,
        frictionEquationStiffness: 5e7, frictionEquationRelaxation: 3,
      }, extra || {}));
      w.addContactMaterial(c);
    };
    cm('human', 'static', 0.75, 0.05);
    cm('human', 'human', 0.5, 0.0);
    cm('human', 'prop', 0.55, 0.08);
    cm('human', 'mat', 0.9, 0.0, { contactEquationStiffness: 2e6, contactEquationRelaxation: 5 });
    cm('human', 'bouncy', 0.5, 0.6);
    cm('human', 'slick', 0.02, 0.05);
    cm('human', 'tramp', 0.6, 0.7);
    // a body tumbling down stairs: clothes and skin slide over the edges instead of hooking onto them
    cm('limp', 'static', 0.22, 0.12); cm('limp', 'human', 0.4, 0.0); cm('limp', 'limp', 0.4, 0.0); cm('limp', 'prop', 0.45, 0.08); cm('limp', 'mat', 0.9, 0.0, { contactEquationStiffness: 2e6, contactEquationRelaxation: 5 }); cm('limp', 'bouncy', 0.5, 0.6); cm('limp', 'slick', 0.02, 0.05); cm('limp', 'tramp', 0.6, 0.7); cm('limp', 'player', 0.0, 0.0);
    // a car on its wheels (car.js does the tyre grip itself)
    cm('car', 'static', 0.12, 0.1); cm('car', 'prop', 0.25, 0.1); cm('car', 'car', 0.25, 0.15); cm('car', 'human', 0.3, 0.05); cm('car', 'limp', 0.3, 0.05); cm('car', 'player', 0.0, 0.0); cm('car', 'mat', 0.4, 0.0); cm('car', 'slick', 0.02, 0.05);
    cm('prop', 'static', 0.5, 0.15);
    cm('prop', 'prop', 0.45, 0.12);
    cm('prop', 'mat', 0.8, 0.0, { contactEquationStiffness: 2e6, contactEquationRelaxation: 5 });
    cm('prop', 'tramp', 0.6, 0.75);
    cm('bouncy', 'static', 0.6, 0.78);
    cm('bouncy', 'prop', 0.5, 0.7);
    cm('bouncy', 'bouncy', 0.5, 0.8);
    cm('bouncy', 'mat', 0.8, 0.3);
    cm('bouncy', 'tramp', 0.6, 0.9);
    cm('player', 'static', 0.0, 0.0);
    cm('player', 'human', 0.0, 0.0);
    cm('player', 'prop', 0.0, 0.0);
    cm('player', 'mat', 0.0, 0.0);
    cm('player', 'bouncy', 0.0, 0.3);
    cm('player', 'slick', 0.0, 0.0);
    cm('player', 'tramp', 0.0, 0.0);
    cm('prop', 'slick', 0.02, 0.1);

    // someone who is walking steers their own feet past each other and their hands past their hips;
    // without this the simple collision shapes would catch on each other at every step
    const bp = w.broadphase, need = bp.needBroadphaseCollision;
    bp.needBroadphaseCollision = function (a, b) {
      const p = a.ud, q = b.ud;
      if (p && q && p.human && p.human === q.human && p.limb && q.limb && (p.limb === 1 || q.limb === 1) && p.human.gait && p.human.gait.live) return false;
      if (p && q && p.human && q.human && p.human.ghost && (p.human.ghost === q.human || (p.human === q.human && (p.limb === 2 || q.limb === 2)))) return false; // a couple in each other's arms (admin.js)
      return need.call(this, a, b);
    };

    FastPhys.install(w); // same results, less work (fastphys.js); its broadphase contains the filter above

    // A static anchor body used to pin things to the world.
    const a = this.anchor = new CANNON.Body({ mass: 0, type: CANNON.Body.STATIC, collisionFilterGroup: 0, collisionFilterMask: 0 });
    a.addShape(new CANNON.Sphere(0.01));
    a.position.set(0, -500, 0);
    a.ud = { type: 'anchor' };
    w.addBody(a);
  },

  setRate(hz) { this.h = 1 / hz; for (const c of this.world.constraints) tuneConstraint(c); },

  add(body, tracked) {
    this.world.addBody(body);
    if (tracked) {
      body.prevP = body.position.clone(); body.prevQ = body.quaternion.clone();
      G.tracked.push(body);
    }
    return body;
  },
  remove(body) {
    if (!body) return;
    // remove constraints that use this body
    const cs = this.world.constraints;
    for (let i = cs.length - 1; i >= 0; i--) if (cs[i].bodyA === body || cs[i].bodyB === body) this.world.removeConstraint(cs[i]);
    this.world.removeBody(body);
    const i = G.tracked.indexOf(body);
    if (i >= 0) G.tracked.splice(i, 1);
    body.removed = true;
  },
  addConstraint(c) { tuneConstraint(c); this.world.addConstraint(c); return c; },
  removeConstraint(c) { if (c) this.world.removeConstraint(c); },

  raycast(from, to, mask, opts) {
    const r = _rayRes; r.reset();
    _rf.set(from.x, from.y, from.z); _rt.set(to.x, to.y, to.z);
    this.world.raycastClosest(_rf, _rt, { collisionFilterMask: mask === undefined ? MASK_SOLID : mask, skipBackfaces: true }, r);
    if (!r.hasHit) return null;
    if (opts && opts.ignore && opts.ignore(r.body)) {
      // step past the ignored body and retry (max 4 times)
      const dir = new V3().subVectors(to, from).normalize();
      let f = toT(r.hitPointWorld).addScaledVector(dir, 0.02);
      for (let k = 0; k < 4; k++) {
        r.reset(); _rf.set(f.x, f.y, f.z);
        this.world.raycastClosest(_rf, _rt, { collisionFilterMask: mask === undefined ? MASK_SOLID : mask, skipBackfaces: true }, r);
        if (!r.hasHit) return null;
        if (!opts.ignore(r.body)) break;
        f = toT(r.hitPointWorld).addScaledVector(dir, 0.02);
      }
      if (opts.ignore(r.body)) return null;
    }
    return {
      body: r.body, shape: r.shape,
      point: new V3(r.hitPointWorld.x, r.hitPointWorld.y, r.hitPointWorld.z),
      normal: new V3(r.hitNormalWorld.x, r.hitNormalWorld.y, r.hitNormalWorld.z),
      distance: from.distanceTo(new V3(r.hitPointWorld.x, r.hitPointWorld.y, r.hitPointWorld.z)),
    };
  },

  // Pin a point of a body to the world (returns constraint)
  pinToWorld(body, worldPoint, maxForce) {
    const pa = new CV3(worldPoint.x - this.anchor.position.x, worldPoint.y - this.anchor.position.y, worldPoint.z - this.anchor.position.z);
    const pb = body.pointToLocalFrame(toC(worldPoint));
    const c = new CANNON.PointToPointConstraint(this.anchor, pa, body, pb, maxForce || 1e6);
    c.collideConnected = false;
    return this.addConstraint(c);
  },
};
const _rayRes = new CANNON.RaycastResult();
const _rf = new CV3(), _rt = new CV3();

function tuneConstraint(c) {
  for (const eq of c.equations) eq.setSpookParams(5e7, 3, Phys.h);
}

// Ball joint with cone + twist limits (+ optional hinge). Axes are given in each body's local frame.
class RagdollJoint extends CANNON.PointToPointConstraint {
  constructor(a, pivotA, b, pivotB, o) {
    const maxForce = o.maxForce || 1e6;
    super(a, pivotA, b, pivotB, maxForce);
    this.collideConnected = false;
    this.cA = o.coneAxisA.clone(); this.cB = o.coneAxisB.clone();
    const cone = this.coneEq = new CANNON.RotationalEquation(a, b, { maxForce });
    cone.maxAngle = o.coneAngle; cone.maxForce = 0; cone.minForce = -maxForce;
    this.equations.push(cone);
    if (o.twistAngle !== undefined) {
      this.tA = o.twistAxisA.clone(); this.tB = o.twistAxisB.clone();
      const t = this.twistEq = new CANNON.RotationalEquation(a, b, { maxForce });
      t.maxAngle = o.twistAngle; t.maxForce = 0; t.minForce = -maxForce;
      this.equations.push(t);
    }
    if (o.hingeAxis) {
      this.hA = o.hingeAxis.clone();
      this.h1 = new CANNON.RotationalEquation(a, b, { maxForce });
      this.h2 = new CANNON.RotationalEquation(a, b, { maxForce });
      this.equations.push(this.h1, this.h2);
    }
  }
  update() {
    super.update();
    const A = this.bodyA, B = this.bodyB;
    A.vectorToWorldFrame(this.cA, this.coneEq.axisA);
    B.vectorToWorldFrame(this.cB, this.coneEq.axisB);
    if (this.twistEq) {
      A.vectorToWorldFrame(this.tA, this.twistEq.axisA);
      B.vectorToWorldFrame(this.tB, this.twistEq.axisB);
    }
    if (this.h1) {
      A.vectorToWorldFrame(this.hA, _hwa);
      B.vectorToWorldFrame(this.hA, _hwb);
      _hwa.tangents(this.h1.axisA, this.h2.axisA);
      this.h1.axisB.copy(_hwb); this.h2.axisB.copy(_hwb);
    }
  }
}
const _hwa = new CV3(), _hwb = new CV3();

// Rope: one-sided distance limit between two local points
class RopeConstraint extends CANNON.Constraint {
  constructor(a, localA, b, localB, length, maxForce) {
    super(a, b, { collideConnected: true });
    this.la = localA.clone(); this.lb = localB.clone(); this.length = length;
    const eq = this.eq = new CANNON.ContactEquation(a, b);
    eq.minForce = -(maxForce || 1e6); eq.maxForce = 0;
    this.equations.push(eq);
    this.stretch = 0;
  }
  update() {
    const A = this.bodyA, B = this.bodyB, eq = this.eq;
    A.vectorToWorldFrame(this.la, _ra); B.vectorToWorldFrame(this.lb, _rb);
    _pa.copy(A.position).vadd(_ra, _pa); _pb.copy(B.position).vadd(_rb, _pb);
    _pb.vsub(_pa, eq.ni);
    const d = eq.ni.length();
    this.stretch = d - this.length;
    if (d < 1e-6) eq.ni.set(0, 1, 0); else eq.ni.scale(1 / d, eq.ni);
    // disable when slack (keeps solver from pulling)
    eq.enabled = d > this.length * 0.999;
    eq.ni.scale(this.length * 0.5, _tmpC);
    _ra.vadd(_tmpC, eq.ri);
    _rb.vsub(_tmpC, eq.rj);
  }
  worldA(out) { this.bodyA.pointToWorldFrame(this.la, _tmpC); return out.set(_tmpC.x, _tmpC.y, _tmpC.z); }
  worldB(out) { this.bodyB.pointToWorldFrame(this.lb, _tmpC); return out.set(_tmpC.x, _tmpC.y, _tmpC.z); }
}
const _ra = new CV3(), _rb = new CV3(), _pa = new CV3(), _pb = new CV3(), _tmpC = new CV3();

// Make a body an entity-friendly object
function makeBody(o) {
  const b = new CANNON.Body({
    mass: o.mass || 0,
    material: o.material,
    type: o.type,
    linearDamping: o.linearDamping !== undefined ? o.linearDamping : 0.02,
    angularDamping: o.angularDamping !== undefined ? o.angularDamping : 0.05,
    collisionFilterGroup: o.group || GROUP.PROP,
    collisionFilterMask: o.mask !== undefined ? o.mask : (GROUP.STATIC | GROUP.PROP | GROUP.HUMAN | GROUP.PLAYER | GROUP.BALLOON),
    allowSleep: o.allowSleep !== undefined ? o.allowSleep : true,
    sleepSpeedLimit: 0.15, sleepTimeLimit: 1.2,
  });
  if (o.position) b.position.set(o.position.x, o.position.y, o.position.z);
  if (o.quaternion) b.quaternion.set(o.quaternion.x, o.quaternion.y, o.quaternion.z, o.quaternion.w);
  b.ud = o.ud || {};
  return b;
}

// Kinematic "hand" bodies for grabbing
function makeKinematicHandle() {
  const b = new CANNON.Body({ mass: 0, type: CANNON.Body.KINEMATIC, collisionFilterGroup: 0, collisionFilterMask: 0 });
  b.addShape(new CANNON.Sphere(0.01));
  b.ud = { type: 'handle' };
  return b;
}
