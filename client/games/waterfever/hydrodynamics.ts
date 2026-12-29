import { Vector3, type Vector3Like, type QuaternionLike } from 'three';

// 圆环按短圆管分段积分水阻力，法向使用投影面积，沿管方向使用表面积。
// 分解方式参考 https://www.orcina.com/webhelp/OrcaFlex/Content/html/Linetheory,Hydrodynamicandaerodynamicloads.htm
export function createRingWater(radius: number, tube: number, density = 1, count = 24) {
  const length = 2 * Math.PI * radius / count;
  // 横向形状阻力与轴向表面摩擦使用不同经验系数。
  const normalDrag = 0.5 * density * 1.1 * 2 * tube * length;
  const tangentDrag = 0.5 * density * 0.02 * 2 * Math.PI * tube * length;
  const displacedMass = density * 2 * Math.PI ** 2 * radius * tube ** 2;
  const outerRadius = radius + tube;
  const solidFraction = 1 - ((radius - tube) / outerRadius) ** 2;
  // 整体绕流的低阶惯性力矩：ρ a³ C (n·w)(n×w)。w 是相对水速，不依赖重力轴。
  // 参考轴对称扁体的惯性力矩形式，以环孔比例减弱系数；这是环体近似，并非圆环实测系数。
  // https://journals.ametsoc.org/view/journals/atsc/79/9/JAS-D-21-0305.1.xml (A5b)
  const inertialTorque = density * outerRadius ** 3 * solidFraction * (1 - (tube / outerRadius) ** 2);
  const segments = Array.from({ length: count }, (_, i) => {
    const angle = (i + 0.5) * 2 * Math.PI / count;
    return { offset: new Vector3(radius * Math.cos(angle), radius * Math.sin(angle), 0), tangent: new Vector3(-Math.sin(angle), Math.cos(angle), 0) };
  });
  const offset = new Vector3(), tangent = new Vector3(), relative = new Vector3();
  const force = new Vector3(), torque = new Vector3(), segmentForce = new Vector3();
  const spinVelocity = new Vector3(), point = new Vector3();
  const meanFlow = new Vector3(), axis = new Vector3(), cross = new Vector3();

  function loads(
    position: Vector3Like,
    rotation: QuaternionLike,
    velocity: Vector3Like,
    omega: Vector3Like,
    waterVelocity: (point: Vector3) => Vector3Like,
  ) {
    force.set(0, 0, 0); torque.set(0, 0, 0); meanFlow.set(0, 0, 0);
    for (const segment of segments) {
      offset.copy(segment.offset).applyQuaternion(rotation);
      tangent.copy(segment.tangent).applyQuaternion(rotation);
      point.copy(position).add(offset);
      spinVelocity.crossVectors(omega, offset);
      relative.copy(waterVelocity(point));
      meanFlow.add(relative);
      relative.sub(velocity).sub(spinVelocity);
      const axial = relative.dot(tangent);
      relative.addScaledVector(tangent, -axial);
      segmentForce.copy(relative).multiplyScalar(normalDrag * relative.length())
        .addScaledVector(tangent, tangentDrag * Math.abs(axial) * axial);
      force.add(segmentForce);
      torque.add(spinVelocity.crossVectors(offset, segmentForce));
    }
    meanFlow.multiplyScalar(1 / count).sub(velocity);
    axis.set(0, 0, 1).applyQuaternion(rotation);
    cross.crossVectors(axis, meanFlow);
    torque.addScaledVector(cross, inertialTorque * axis.dot(meanFlow));
    return { force, torque };
  }
  return { loads, displacedMass };
}
