const radians = Math.PI / 180;

// 浏览器的 beta / gamma 固定使用设备竖屏坐标；转屏时转换到当前画面坐标。
export function gravityFromTilt(beta: number, gamma: number, neutral: { beta: number; gamma: number }, screenAngle = 0) {
  const pitch = beta * radians;
  const roll = gamma * radians;
  const angle = screenAngle * radians;
  const zeroRoll = neutral.gamma * radians;
  const zeroPitch = (neutral.beta - 90) * radians;
  const deviceX = Math.sin(roll) * Math.cos(pitch);
  const deviceY = -Math.sin(pitch);
  const deviceZ = -Math.cos(roll) * Math.cos(pitch);
  const x = deviceX * Math.cos(zeroRoll) + deviceZ * Math.sin(zeroRoll);
  const rotatedZ = -deviceX * Math.sin(zeroRoll) + deviceZ * Math.cos(zeroRoll);
  const y = deviceY * Math.cos(zeroPitch) - rotatedZ * Math.sin(zeroPitch);
  const z = deviceY * Math.sin(zeroPitch) + rotatedZ * Math.cos(zeroPitch);
  return {
    x: 9.81 * (x * Math.cos(angle) + z * Math.sin(angle)),
    y: 9.81 * y,
    z: 9.81 * (z * Math.cos(angle) - x * Math.sin(angle)),
  };
}
