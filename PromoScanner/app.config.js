const fs = require('fs');
const path = require('path');
const { execSync } = require('child_process');

function getGitBranch() {
  // 1. EAS Build ou CI environment variables
  if (process.env.EAS_BUILD_GIT_COMMIT_REF) {
    return process.env.EAS_BUILD_GIT_COMMIT_REF.trim();
  }
  if (process.env.GIT_BRANCH) {
    return process.env.GIT_BRANCH.trim();
  }

  // 2. Leitura direta do ficheiro .git/HEAD
  try {
    const gitHeadPath = path.resolve(__dirname, '..', '.git', 'HEAD');
    if (fs.existsSync(gitHeadPath)) {
      const head = fs.readFileSync(gitHeadPath, 'utf8').trim();
      if (head.startsWith('ref: refs/heads/')) {
        return head.replace('ref: refs/heads/', '').trim();
      }
    }
  } catch (e) {}

  // 3. Fallback para comando git
  try {
    const gitCmd = process.platform === 'win32' && fs.existsSync('C:\\Program Files\\Git\\cmd\\git.exe')
      ? '"C:\\Program Files\\Git\\cmd\\git.exe"'
      : 'git';
    return execSync(`${gitCmd} rev-parse --abbrev-ref HEAD`, { encoding: 'utf8' }).trim();
  } catch (e) {}

  return 'develop';
}

module.exports = ({ config }) => {
  const branch = getGitBranch();
  const forcedEnv = process.env.APP_ENV; // 'PROD' ou 'DEV'

  // Regra Estrita: Apenas branch 'main' usa o servidor de produção (165.227.173.57:8080)
  // Qualquer outra branch (develop, feat/*) ou build em máquina de dev usa 159.173.143.87:8080
  const isProduction = forcedEnv === 'PROD' || (forcedEnv !== 'DEV' && (branch === 'main' || branch === 'refs/heads/main'));

  const PROD_API_URL = "http://165.227.173.57:8080";
  const DEV_API_URL = "http://159.173.143.87:8080";

  const apiBaseUrl = isProduction ? PROD_API_URL : DEV_API_URL;
  const appEnv = isProduction ? 'PROD' : 'DEV';
  const appName = isProduction ? 'Promo Scanner' : 'Promo Scanner [DEV]';

  return {
    ...config,
    name: appName,
    extra: {
      ...(config.extra || {}),
      apiBaseUrl,
      appEnv,
      isDev: !isProduction,
      gitBranch: branch,
    },
  };
};
