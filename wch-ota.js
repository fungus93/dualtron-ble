/*
 * wch-ota.js — Dualtron EY4 / New EY3 (WCH CH58x) BLE OTA firmware yükleyici
 * ---------------------------------------------------------------------------
 * Resmi Dualtron uygulamasının (3.1.0) içindeki WCH kütüphanesinden
 * (cn.wch.otalib) birebir çıkarılmıştır. Hiçbir şey tahmin değildir;
 * komut baytları, adres hesabı ve sıra uygulamadaki kodun aynısıdır.
 *
 * İKİ AŞAMA:
 *   1) enterOtaMode()  — normal uygulama protokolü (FE60/FE63) üzerinden,
 *      ekranı bootloader'a resetler. Ekran bağlantıyı keser ve "otaotaota"
 *      adıyla, FEE0/FEE1 servisiyle yeniden yayına başlar.
 *   2) WchOta.run()    — "otaotaota" cihazına (FEE0/FEE1) bağlanıp hex'i
 *      yazar: image-info -> erase -> program -> verify -> end.
 *
 * ⚠️  2. aşama tamamlanmadan bırakırsan ekran kalıcı olarak "otaotaota"
 *     durumunda takılır (brick). Batarya dolu, scooter hareketsiz olsun,
 *     bağlantıyı kesme. Yalnızca kendi/müşteri cihazında, izinle kullan.
 */

'use strict';

// ---- Normal uygulama protokolü (ekranı OTA'ya sokmak için) -----------------
const APP_SERVICE = '0000fe60-0000-1000-8000-00805f9b34fb';
const APP_WRITE_OTA = '0000fe63-0000-1000-8000-00805f9b34fb'; // CHARACTERISTIC_WRITE_UUID2

// Model -> OTA anahtar kelimesi (uygulamadaki deviceNameCMD eşlemesi, 2A29'dan)
const OTA_KEYWORD = {
  EY1: 'miniey1', EY2: 'miniey2', EY2S: 'miniey2s', 'NEW EY3': 'miniey3',
  EY3: 'miniey3', EY4: 'miniey4', EYSN: 'minieysn', EYSNS: 'minieysns',
  EYA: 'minieyA',
};

// ---- WCH bootloader (OTA) protokolü ---------------------------------------
const OTA_SERVICE = '0000fee0-0000-1000-8000-00805f9b34fb';
const OTA_CHAR    = '0000fee1-0000-1000-8000-00805f9b34fb';

// ISP komutları (cn.wch.otalib.command.CommandUtil)
const CMD_PROGRAM = 0x80; // Byte.MIN_VALUE
const CMD_ERASE   = 0x81; // -127
const CMD_VERIFY  = 0x82; // -126
const CMD_END     = 0x83; // -125
const CMD_INFO    = 0x84; // -124  (CMD_ISP_INFO)

// CH58x (EY4/EY3) için adres tabanı. CH583 => 16. (updateAddressBase)
const ADDRESS_BASE = 16;

const le16 = (v) => [v & 0xff, (v >> 8) & 0xff];
const u32le = (b, o) => (b[o] | (b[o+1]<<8) | (b[o+2]<<16) | (b[o+3]<<24)) >>> 0;

/**
 * 1. AŞAMA — Normal protokolde bağlıyken çağır (senin mevcut index.html
 * bağlantın üzerinden de yapılabilir: FE60 servisinde FE63'e şu baytları
 * WRITE ile gönder). Burada bağımsız bir yardımcı veriyorum.
 *
 * @param {BluetoothRemoteGATTServer} server  FE60 servisli ekranın GATT'ı
 * @param {string} model  'EY4' | 'NEW EY3' | ...
 */
async function enterOtaMode(server, model) {
  const key = OTA_KEYWORD[model];
  if (!key) throw new Error('bilinmeyen model: ' + model);
  const svc = await server.getPrimaryService(APP_SERVICE);
  const ch  = await svc.getCharacteristic(APP_WRITE_OTA);
  const bytes = new TextEncoder().encode(key); // ör. "miniey4" = 6D 69 6E 69 65 79 34
  // Uygulama bunu düz ASCII olarak yazar (çerçeve/şifre YOK).
  await ch.writeValue(bytes);
  // Ardından ekran ~1 sn içinde kendini bootloader'a resetler ve bağlantı düşer.
  return key;
}

// Tarayıcıdan "otaotaota" bootloader cihazını seçtir.
async function requestOtaDevice() {
  return navigator.bluetooth.requestDevice({
    filters: [{ services: [OTA_SERVICE] }],
    optionalServices: [OTA_SERVICE],
  });
}

/** Intel HEX -> { data: Uint8Array, startAddr } (FileParseUtil.parseHexFile) */
function parseHex(text) {
  let base = 0, format = 0;      // format: 0 yok, 2 segment(<<4), 4 linear(<<16)
  let minAddr = -1, maxAddr = -1, lastLen = 0, total = 0;
  const elems = [];
  for (let raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line) continue;
    if (line[0] !== ':') throw new Error("hex ':' ile başlamıyor");
    const len  = parseInt(line.substr(1, 2), 16);
    const off  = parseInt(line.substr(3, 4), 16);
    const type = parseInt(line.substr(7, 2), 16);
    const data = [];
    for (let i = 0; i < len; i++) data.push(parseInt(line.substr(9 + i*2, 2), 16));
    if (type === 0) {
      let addr;
      if (format === 0)      addr = off;
      else if (format === 2) addr = (base << 4) + off;
      else                   addr = (base << 16) + off; // format 4
      minAddr = (minAddr < 0) ? addr : Math.min(addr, minAddr);
      if (maxAddr < 0) { maxAddr = addr; lastLen = data.length; }
      else { if (addr >= maxAddr) { maxAddr = addr; lastLen = data.length; } }
      elems.push({ addr, data });
      total += data.length;
    } else if (type === 1) break;                 // EOF
    else if (type === 2) { base = (data[0]<<8)|data[1]; format = 2; }
    else if (type === 4) { base = (data[0]<<8)|data[1]; format = 4; }
    // type 3/5 yok sayılır
  }
  const realSize = (maxAddr - minAddr) + lastLen;
  const size = Math.max(realSize, total);
  const out = new Uint8Array(size);            // boşluklar 0x00 kalır
  for (const e of elems) out.set(e.data, e.addr - minAddr);
  return { data: out, startAddr: minAddr };
}

class WchOta {
  constructor(characteristic) { this.ch = characteristic; this._stop = false; }
  cancel() { this._stop = true; }

  async _writeRead(bytes) {            // writeAndRead: yaz, sonra oku
    // Uygulama FEE1'i WRITE_TYPE_NO_RESPONSE yapıp cevabı READ ile alır.
    // Handshake kararsızsa writeValueWithResponse deneyebilirsin.
    await this.ch.writeValueWithoutResponse(Uint8Array.from(bytes));
    const dv = await this.ch.readValue();
    return new Uint8Array(dv.buffer);
  }
  async _write(bytes) {                // program/verify: cevapsız yaz
    await this.ch.writeValueWithoutResponse(Uint8Array.from(bytes));
  }

  /** image-info (0x84 0x12) -> 20 bayt cevabı çöz (ParseUtil.parseImageFromResponse) */
  async getImageInfo() {
    const r = await this._writeRead([CMD_INFO, 0x12]);
    if (!r || r.length !== 20) throw new Error('image-info cevabı geçersiz');
    const typeB = r[0];
    const type = typeB === 1 ? 'A' : typeB === 2 ? 'B' : 'UNKNOWN';
    const runningOffset = u32le(r, 1);
    const blockSize = (r[6] * 256) + r[5];
    const chip = (r[7] === 131 && r[8] === 0) ? 'CH583'
               : (r[7] === 121 && r[8] === 0) ? 'CH579'
               : (r[7] === 115 && r[8] === 0) ? 'CH573'
               : 'UNKNOWN';
    return { type, runningOffset, blockSize, chip, raw: r };
  }

  /** Uygulamanın A/B banka yasallık denetimi (CH58x). Yeni image'ı ters bankaya yazar. */
  checkImageLegal(info, imgData) {
    if (imgData.length < 8) return false;
    const imgOffset = u32le(imgData, 4);        // image başlığındaki hedef offset
    if (info.type === 'A' && imgOffset > 229376) return false;        // 0x38000
    if (info.type === 'B' && imgOffset < 229376) return false;
    if (info.type === 'A' && imgOffset > 16384 && imgOffset < 65536) return false;
    return true;
  }

  /**
   * Tam yükleme. hexText = .hex dosyasının metni.
   * cb: {onLog, onProgress(phase, done, total)} — opsiyonel.
   */
  async run(hexText, cb = {}) {
    const log = (m) => cb.onLog && cb.onLog(m);
    this._stop = false;

    const info = await this.getImageInfo();
    log(`image: slot ${info.type}, chip ${info.chip}, blockSize ${info.blockSize}`);
    if (info.chip === 'UNKNOWN') throw new Error('bilinmeyen çip');

    const { data, startAddr } = parseHex(hexText);
    log(`hex: ${data.length} bayt, başlangıç 0x${startAddr.toString(16)}`);

    if ((info.chip === 'CH583' || info.chip === 'CH573') &&
        !this.checkImageLegal(info, data)) {
      throw new Error('image bu bankaya uygun değil (yanlış sürüm/dosya?)');
    }
    if (!info.blockSize) throw new Error('blockSize 0');

    // ---- ERASE (0x81) ----
    const nBlocks = Math.floor((data.length + info.blockSize - 1) / info.blockSize);
    log(`erase: addr 0x${startAddr.toString(16)}, ${nBlocks} blok`);
    const eraseCmd = [CMD_ERASE, 0x00,
      ...le16(Math.floor(startAddr / ADDRESS_BASE)),
      ...le16(nBlocks & 0xffff)];
    const er = await this._writeRead(eraseCmd);
    if (!er || er.length === 0 || er[0] !== 0) throw new Error('erase başarısız');
    log('erase OK');

    // ---- PROGRAM (0x80) ---- 16 baytlık parçalar, cevapsız yaz
    cb.onProgress && cb.onProgress('program', 0, data.length);
    for (let i = 0; i < data.length; i += 16) {
      if (this._stop) throw new Error('iptal');
      const n = Math.min(16, data.length - i);
      const a = Math.floor((startAddr + i) / ADDRESS_BASE);
      const pkt = [CMD_PROGRAM, n, ...le16(a), ...data.subarray(i, i + n)];
      await this._write(pkt);
      cb.onProgress && cb.onProgress('program', i + n, data.length);
    }
    log('program OK');

    // ---- VERIFY (0x82) ---- aynı parçalama; sonda tek okuma
    cb.onProgress && cb.onProgress('verify', 0, data.length);
    for (let i = 0; i < data.length; i += 16) {
      if (this._stop) throw new Error('iptal');
      const n = Math.min(16, data.length - i);
      const a = Math.floor((startAddr + i) / ADDRESS_BASE);
      const pkt = [CMD_VERIFY, n, ...le16(a), ...data.subarray(i, i + n)];
      await this._write(pkt);
      cb.onProgress && cb.onProgress('verify', i + n, data.length);
    }
    await new Promise(r => setTimeout(r, 1000));
    const vr = new Uint8Array((await this.ch.readValue()).buffer);
    if (!vr || vr.length === 0 || vr[0] !== 0) throw new Error('verify başarısız');
    log('verify OK');

    // ---- END (0x83 0x12) ----
    await this._write([CMD_END, 0x12]);
    log('bitti — ekran yeni yazılımla yeniden başlayacak');
  }
}

// Tarayıcı global'i veya modül export'u
if (typeof window !== 'undefined') {
  window.WchOta = WchOta;
  window.wchOtaHelpers = { enterOtaMode, requestOtaDevice, parseHex,
                           OTA_SERVICE, OTA_CHAR, OTA_KEYWORD };
}
if (typeof module !== 'undefined' && module.exports) {
  module.exports = { WchOta, enterOtaMode, requestOtaDevice, parseHex,
                     OTA_SERVICE, OTA_CHAR, OTA_KEYWORD };
}
