import crypto from 'node:crypto';

export function verifyPaystackWebhook(rawBody,{modernHeader,legacyHeader,webhookSecret,secretKey,now=Math.floor(Date.now()/1000)}){
  if(!Buffer.isBuffer(rawBody))return false;
  if(modernHeader&&webhookSecret){
    let timestamp=null;const signatures=[];
    for(const part of modernHeader.split(',')){
      const split=part.indexOf('=');if(split<0)continue;
      const key=part.slice(0,split).trim(),value=part.slice(split+1).trim();
      if(key==='t'){if(timestamp!==null||!/^\d+$/.test(value))return false;timestamp=Number(value)}
      else if(key==='v1'){const colon=value.indexOf(':');if(colon>0)signatures.push(value.slice(colon+1))}
    }
    if(timestamp!==null&&Math.abs(now-timestamp)<=300){
      const expected=crypto.createHmac('sha512',webhookSecret).update(`${timestamp}.`).update(rawBody).digest();
      if(signatures.some(hex=>/^[a-f0-9]{128}$/.test(hex)&&crypto.timingSafeEqual(expected,Buffer.from(hex,'hex'))))return true;
    }
  }
  if(legacyHeader&&secretKey&&/^[a-f0-9]{128}$/.test(legacyHeader)){
    const expected=crypto.createHmac('sha512',secretKey).update(rawBody).digest();
    return crypto.timingSafeEqual(expected,Buffer.from(legacyHeader,'hex'));
  }
  return false;
}
