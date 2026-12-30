import net from 'node:net';

const EVERYWHERE = {
  '0.0.0.0': '127.0.0.1',
  '::': '::1',
  '0000:0000:0000:0000:0000:0000:0000:0000': '::1',
};

/**
 * Before it starts, Vite tries its port on every address of the machine, whatever its `host`:
 * Windows then asks the person to let Node through the firewall. A preview is only for this
 * machine: an address that means « every one » becomes the local one.
 */
export function listenOnlyHere() {
  const { listen } = net.Server.prototype;
  net.Server.prototype.listen = function (port, host, ...rest) {
    return listen.call(this, port, EVERYWHERE[host] ?? host, ...rest);
  };
}
