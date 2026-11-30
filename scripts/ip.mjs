import os from "os";

// 打印本机局域网地址，方便手机访问（连哪个网络就显示哪个 IP）
const nets = os.networkInterfaces();
for (const [name, addrs] of Object.entries(nets)) {
  for (const a of addrs || []) {
    if (a.family === "IPv4" && !a.internal) {
      console.log(`  ${name}  →  http://${a.address}:3000`);
    }
  }
}
