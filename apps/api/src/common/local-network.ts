import { BlockList, isIP } from 'node:net';
import type { Request } from 'express';

const privateRanges = new BlockList();
privateRanges.addSubnet('127.0.0.0', 8);
privateRanges.addSubnet('10.0.0.0', 8);
privateRanges.addSubnet('172.16.0.0', 12);
privateRanges.addSubnet('192.168.0.0', 16);
privateRanges.addAddress('::1', 'ipv6');
privateRanges.addSubnet('fc00::', 7, 'ipv6');
privateRanges.addSubnet('fe80::', 10, 'ipv6');

const TUNNEL_HEADERS = ['cf-ray', 'cf-connecting-ip', 'cdn-loop'];

function isPrivateIp(address: string | undefined) {
  const ip = address?.replace(/^\[|\]$/g, '') ?? '';
  const family = isIP(ip);
  return (
    family !== 0 && privateRanges.check(ip, family === 6 ? 'ipv6' : 'ipv4')
  );
}

export function isLocalRequest(req: Request) {
  return (
    !TUNNEL_HEADERS.some((name) => req.headers[name] !== undefined) &&
    isPrivateIp(req.ip) &&
    (req.hostname === 'localhost' || isPrivateIp(req.hostname))
  );
}

export const devOpenAdmin = () =>
  process.env.DEV_OPEN_ADMIN === '1' && process.env.NODE_ENV !== 'production';
