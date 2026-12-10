// The development site alone can opt in. This cannot enable administrator QR on another deployment.
export function adminQrEnabled(env: NodeJS.ProcessEnv = process.env) {
  return env.QR_LOGIN_ALLOW_DEV_ADMINS === 'true' && env.QR_LOGIN_ORIGIN === 'https://pro-dev.mindmap.ai.kr';
}
// Only pass claims obtained from a verified GoTrue JWT. Do not accept request metadata as proof.
export function hasPasswordAmr(amr: unknown) {
  return Array.isArray(amr) && amr.some(entry => entry && typeof entry === 'object' && entry.method === 'password');
}
