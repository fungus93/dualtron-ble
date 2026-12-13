# dualtron-ble

**English** · [Türkçe](README.tr.md)

A single-file browser panel (`index.html`) that connects to Dualtron **EY4** and **New EY3** displays
over **Bluetooth** from a phone or a computer. Written for an ESC repair and test bench.

- Live data: speed, current, voltage, battery %, range, gear, brake, error bits, temperatures, distance.
  Speed and current charts, raw frame log, CSV download.
- Settings: every setting found in the app (system, user, user 2, RGB light) is read and can be written
  one at a time. Clock setting, restart.
- **Remove device identity:** clears the model name left over from a previous scooter and sets the
  display and Bluetooth name to "DUALTRON".
- **Password (lock):** a 4-digit PIN can be set on the display to lock it, and the lock can be removed.
  Since the PIN can be read anyway, this is not real security.

> **Status:** On a real New EY3, connecting and writing the model name and battery voltage worked. The
> other setting writes and the scale of the live data fields have not been compared on a real device yet.

## Usage

Open it in **Chrome/Edge** on a desktop computer or **Android** (it needs Web Bluetooth; it does not work
on iPhone or in Firefox). The page must be opened over https or as a local file.

1. **Connect via Bluetooth** → pick the display from the list.
2. Live data is read once a second. Settings are read on connect and refreshed with "Read settings now".
3. To change a setting, pick the new value and press **Write** on that row. While "Ask before writing"
   is on, the old and new values are shown and you are asked to confirm.

**Language:** the **EN / TR** button at the top right switches the interface between English and
Turkish. The choice is remembered in the browser; the first visit follows the browser's language.

While the Dualtron app on the phone is connected, the display may refuse a second connection.

The page only writes through the "Write" buttons. Factory reset, BMS commands and firmware update were
left out on purpose.

## Password and lock

The display's lock password is checked **by the phone app, not by the display**: the app reads the
password from the display and compares it with the 4 digits entered, on its own. So the lock is not real
security. A locked device still connects normally and all data and settings can be read; even the stored
4-digit password comes in plain text in the user settings (command 2). The panel shows it as "Stored
password" on the Device card.

A PIN can also be set from the "Password (lock)" card: the panel uses the user write (command 130) with
selector byte p1=32 and writes the PIN to p6 (low byte) and p7 (high 6 bits), then turns the lock on with
selector p0=32, p3 bit7 = 1. "Remove lock" sends the same command with p3 bit7 = 0. The old PIN is not
needed (the app checks itself, not the display). Use this only on your own devices or with the owner's
permission.

## Protocol

Source: an analysis of the official Dualtron Android app (3.1.0). The app itself is not in this repo,
only the protocol information. This is the Bluetooth protocol between the phone and the display; the
wired line between the display and the controller may be different.

- Service `FE60`, write `FE61`, notify `FE62`. The model name is read from the manufacturer name in the
  Device Information service (`2A29`). The app treats a name containing "EY3" as "NEW EY3" and one
  containing "EY4" as "EY4", and sends both the same commands.
- A frame is 16 bytes: `AA`, seed (random 0–9), command, 11 data bytes, sum, `EE`.
- Encryption: `k = (((seed + 33) * 73) ^ 169) & 249` is added to every data byte (mod 256). Subtract it to
  decode. A reply carries its own seed.
- Sum: the low byte of the sum of bytes 1–13 (the app does not check it on incoming frames).
- Read request: the data bytes are zero, so on the wire they are all `k`. The app requests command 0
  once a second, and 5 and 7 every 10 seconds.

| Command | Content |
|---|---|
| 0 live | p0 bit7 brake, bit6 hall, bit5 throttle, bit4 controller, bit3 motor error · p1 bit7 safe mode, low 7 bits battery % · trip = (p2 + (p3 & 15)·256)/10 km · gear = (p3 >> 4) & 7 · total km = (p3 >> 7)·65536 + p4·256 + p5 · p6 speed km/h · p7 power (raw) · p8 current A · p9 voltage V · p10 range km |
| 1 system | p0 & 63 motor pole count, & 192 system speed limit · p1 & 0x7F battery voltage V, bit7 high bit of the wheel size · wheel = ((p1 >> 7)·256 + p2)/10 inches · p4 bit6 CCS, bit7 PAS · p5 bit4 range display, (p5 & 224) >> 5 number of gears · p6 battery capacity Ah · p7–p9 range parameters · p10 motor protection temperature |
| 2 user | p2 speed limit (& 0x7F), bit7 zero start · p3 bit7 password, bit3 miles, (p3 & 0x70) >> 4 brake level, & 7 torque · p4 & 7 soft start, bit3 ABS, >> 5 screen brightness · p5 & 31 auto power-off, bit5 eco, bit6 cruise, bit7 show voltage · p7 bit7 unlocked · p8 & 31 safe mode · p6 + (p7 & 63)·256 stored password (while p3 bit7 is set) |
| 10 user2 | p2 & 15 gear lever, bit4 TCS, bit5 AVAS, bit6 auto unlock, bit7 charging light · p4 bit0 headlight, >> 1 headlight level · p5 bit0 BT remote, bit1 = 0 legal speed in turbo |
| 5 device2 | p0 controller temperature · time = p2·256 + p1 min · p3 top speed · p6 max motor, p7 max controller temperature · p8 controller type (0 Ruisa square wave, 1 Zhaoyi FOC, 2 Linou square wave, 3 Haibo FOC, 4 Haibo FOC 2) · p9 display version · p10 EY4 type |
| 7 temperature | p9 motor temperature · p8 bit6 sensor present, bit4 negative |

**Writing settings (in the page).** The app writes each setting on its own: it first reads the group,
then sends the same 11 bytes back, encrypted, with only that field changed. The display replies with the
new state of the group.

| Group | Read / write | Write rule |
|---|---|---|
| System | 1 / 129 | The byte is changed directly. Voltage: p1 = V \| (p1 & 0x80) (36–84). Wheel: w = inches·10, p1 bit7 = bit 8 of w, p2 = w & 255 (8.0–15.0). Poles: p0 = n \| (p0 & 192) (5–30). System speed limit: p0 bits 6–7 (0 off, 64 = 25, 128 = 20, 192 = 24 km/h). Number of gears: p5 bits 5–7. Range display p5 bit4. CCS p4 bit6, PAS p4 bit7. Capacity p6 (Ah). Range parameters p7–p9. Motor protection temperature p10. |
| User | 2 / 130 | A selector byte says which field changed, and only that field's value is written to the target byte. p0 = 1 speed limit → p2 = km/h · 2 zero start → p2 = 128/0 · 4 torque → p3 = 1–3 · 8 units → p3 = 0 km / 8 miles · 16 brake (EBS) → p3 = level << 4 · 32 lock → p3 · 64 soft start → p4 = 0–5 · 128 ABS → p4 = 8/0. p1 = 1 brightness → p4 = n << 5 · 2 auto power-off → p5 = min · 4 eco → p5 = 32/0 · 8 cruise → p5 = 64/0 · 16 gauge → voltage p5 = 128, battery % p5 = 0, range/total km/trip p10 = (p10 & 248) \| 1/4/2; with the same selector, drive mode → p10 = (p10 & 207) \| 48 dual / 16 rear / 32 front / 0 default · 128 safe mode → p8 = 0–30. p1 = 0: prevent BMS cut-off → p8 = 96/32, weight → p9 = kg \| 128. No selector: assist mode → p8 = 128/0. |
| User 2 | 10 / 138 | The byte is changed directly. p0/p1 rear/front motor (Tron effect) % 5–100 · p2 bits 0–3 gear, bit4 TCS, bit5 AVAS, bit6 unlock on approach, bit7 charging light · p3 proximity distance (m/10, 0 off) · p4 bit0 headlight, headlight level p4 = (n << 1) \| 1 · p5 bit0 BT remote, bit1 = 0 legal speed in turbo, bit2 reset legal speed automatically, bits 3–4 legal speed (8 = 25, 16 = 20, 24 = 24 km/h). |
| Light | 3 / 131 | p0 bit7 on, bit6 single colour, bits 0–5 mode · p1 speed · p2–p4, p5–p7, p8–p10 colour 1/2/3 (RGB). |
| Clock | – / 134 | p0 hour, p1 minute, p2 second. |
| Restart | – / 253 | Not encrypted: p0 = 99, p1 = 114 ("cr"). |

Left out of the page on purpose: system password, factory reset, NFC reset, BMS commands, firmware
update. On a real New EY3, writing the model name and battery voltage worked; the other writes have not
been tried yet.

**Remove device identity / model name (command 132, in the page):** the name shown on the display and in
the Bluetooth list is the model name the app writes during factory pairing. It is sent unencrypted:
`AA 00 84 <length> <up to 10 characters> <sum> EE`. The "Remove device identity" button sets this name to
"DUALTRON": `AA 00 84 08 44 55 41 4C 54 52 4F 4E 00 00 F5 EE`. This clears the identity left over from a
previous scooter. **Verified on a real New EY3:** the name on the display changed with this command; the
device switches itself off after the write. (The app also has command 141 "nickname", but on the New EY3
that is not the name shown on the display; it is not in the page.)

The other write command not used in the page: 137 system3 (voltage adapter, NFC reset).
