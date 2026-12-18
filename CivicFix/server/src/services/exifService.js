/**
 * Pure-JS JPEG EXIF APP1 builder & reader for embedding live GPS coordinates,
 * accuracy (GPSDOP), and capture timestamp into JPEG buffers without external native dependencies.
 */

function toExifDateStrings(isoOrDate) {
  const d = isoOrDate ? new Date(isoOrDate) : new Date();
  const valid = Number.isNaN(d.getTime()) ? new Date() : d;
  const pad = (n) => String(n).padStart(2, '0');
  const dateColon = `${valid.getUTCFullYear()}:${pad(valid.getUTCMonth() + 1)}:${pad(valid.getUTCDate())}`;
  const timeColon = `${pad(valid.getUTCHours())}:${pad(valid.getUTCMinutes())}:${pad(valid.getUTCSeconds())}`;
  return {
    exifDateTime: `${dateColon} ${timeColon}`,
    gpsDateStamp: dateColon,
    hours: valid.getUTCHours(),
    minutes: valid.getUTCMinutes(),
    seconds: valid.getUTCSeconds(),
  };
}

function decimalToDmsRationals(decimal) {
  const abs = Math.abs(Number(decimal) || 0);
  const deg = Math.floor(abs);
  const minFloat = (abs - deg) * 60;
  const min = Math.floor(minFloat);
  const secFloat = (minFloat - min) * 60;
  const secScaled = Math.round(secFloat * 10000);
  return [
    [deg, 1],
    [min, 1],
    [secScaled, 10000],
  ];
}

function writeAsciiBuffer(str) {
  return Buffer.from(`${str}\0`, 'ascii');
}

/**
 * Builds a valid TIFF-encoded APP1 EXIF segment containing:
 * - IFD0: Software, DateTime, ExifIFDPointer, GPSInfoIFDPointer
 * - ExifIFD: DateTimeOriginal, UserComment
 * - GPSIFD: GPSVersionID, GPSLatitudeRef, GPSLatitude, GPSLongitudeRef, GPSLongitude, GPSTimeStamp, GPSDOP, GPSDateStamp
 */
export function buildExifApp1Segment({ lat, lng, accuracyMeters = null, capturedAt = null, captureMethod = 'getUserMedia' }) {
  const parsedLat = Number(lat);
  const parsedLng = Number(lng);
  if (!Number.isFinite(parsedLat) || !Number.isFinite(parsedLng)) {
    return null;
  }

  const { exifDateTime, gpsDateStamp, hours, minutes, seconds } = toExifDateStrings(capturedAt);
  const latRef = parsedLat >= 0 ? 'N' : 'S';
  const lngRef = parsedLng >= 0 ? 'E' : 'W';
  const latDms = decimalToDmsRationals(parsedLat);
  const lngDms = decimalToDmsRationals(parsedLng);

  const softwareBuf = writeAsciiBuffer(`CivicFix-LiveCapture/${captureMethod}`);
  const dateTimeBuf = writeAsciiBuffer(exifDateTime);
  const dateTimeOrigBuf = writeAsciiBuffer(exifDateTime);
  const gpsDateBuf = writeAsciiBuffer(gpsDateStamp);
  const userCommentPayload = Buffer.concat([
    Buffer.from('ASCII\0\0\0', 'ascii'),
    Buffer.from(
      JSON.stringify({
        lat: Number(parsedLat.toFixed(6)),
        lng: Number(parsedLng.toFixed(6)),
        accuracyMeters: accuracyMeters !== null && Number.isFinite(Number(accuracyMeters)) ? Number(accuracyMeters) : null,
        capturedAt: capturedAt || new Date().toISOString(),
        source: captureMethod,
      }),
      'utf8'
    ),
  ]);

  // TIFF Header (Big Endian "MM", 42, offset to IFD0 = 8)
  const tiffHeader = Buffer.from([0x4d, 0x4d, 0x00, 0x2a, 0x00, 0x00, 0x00, 0x08]);

  // Entry helper (12 bytes per IFD entry)
  const makeEntry = (tag, type, count, valueOrOffset) => {
    const b = Buffer.alloc(12);
    b.writeUInt16BE(tag, 0);
    b.writeUInt16BE(type, 2);
    b.writeUInt32BE(count, 4);
    if (Buffer.isBuffer(valueOrOffset)) {
      valueOrOffset.copy(b, 8, 0, Math.min(4, valueOrOffset.length));
    } else {
      b.writeUInt32BE(valueOrOffset >>> 0, 8);
    }
    return b;
  };

  const makeRationalBlock = (pairs) => {
    const buf = Buffer.alloc(pairs.length * 8);
    pairs.forEach(([num, den], idx) => {
      buf.writeUInt32BE(num >>> 0, idx * 8);
      buf.writeUInt32BE(den >>> 0, idx * 8 + 4);
    });
    return buf;
  };

  // Layout offsets relative to TIFF start:
  // IFD0: 4 entries -> 2 + 4*12 + 4 = 54 bytes (at offset 8..62)
  const ifd0Offset = 8;
  const ifd0Count = 4;
  const ifd0Size = 2 + ifd0Count * 12 + 4;

  // ExifIFD: 2 entries -> 2 + 2*12 + 4 = 30 bytes
  const exifIfdOffset = ifd0Offset + ifd0Size;
  const exifIfdCount = 2;
  const exifIfdSize = 2 + exifIfdCount * 12 + 4;

  // GPSIFD: 8 entries -> 2 + 8*12 + 4 = 102 bytes
  const gpsIfdOffset = exifIfdOffset + exifIfdSize;
  const gpsIfdCount = 8;
  const gpsIfdSize = 2 + gpsIfdCount * 12 + 4;

  // Data area starts after GPSIFD
  let cursor = gpsIfdOffset + gpsIfdSize;
  const dataChunks = [];
  const allocData = (buf) => {
    const off = cursor;
    dataChunks.push(buf);
    cursor += buf.length;
    return off;
  };

  const softwareOff = allocData(softwareBuf);
  const dateTimeOff = allocData(dateTimeBuf);
  const dateTimeOrigOff = allocData(dateTimeOrigBuf);
  const userCommentOff = allocData(userCommentPayload);
  const latRatOff = allocData(makeRationalBlock(latDms));
  const lngRatOff = allocData(makeRationalBlock(lngDms));
  const timeRatOff = allocData(
    makeRationalBlock([
      [hours, 1],
      [minutes, 1],
      [seconds, 1],
    ])
  );
  const dopScaled = accuracyMeters !== null && Number.isFinite(Number(accuracyMeters))
    ? Math.max(1, Math.round(Number(accuracyMeters) * 100))
    : 100;
  const dopRatOff = allocData(makeRationalBlock([[dopScaled, 100]]));
  const gpsDateOff = allocData(gpsDateBuf);

  // Build IFD0 (tags sorted ascending: 0x0131, 0x0132, 0x8769, 0x8825)
  const ifd0CountBuf = Buffer.alloc(2);
  ifd0CountBuf.writeUInt16BE(ifd0Count, 0);
  const ifd0Next = Buffer.alloc(4); // 0
  const ifd0Buf = Buffer.concat([
    ifd0CountBuf,
    makeEntry(0x0131, 2, softwareBuf.length, softwareOff), // Software
    makeEntry(0x0132, 2, dateTimeBuf.length, dateTimeOff), // DateTime
    makeEntry(0x8769, 4, 1, exifIfdOffset), // ExifIFDPointer
    makeEntry(0x8825, 4, 1, gpsIfdOffset), // GPSInfoIFDPointer
    ifd0Next,
  ]);

  // Build ExifIFD (tags sorted ascending: 0x9003, 0x9286)
  const exifCountBuf = Buffer.alloc(2);
  exifCountBuf.writeUInt16BE(exifIfdCount, 0);
  const exifNext = Buffer.alloc(4);
  const exifIfdBuf = Buffer.concat([
    exifCountBuf,
    makeEntry(0x9003, 2, dateTimeOrigBuf.length, dateTimeOrigOff), // DateTimeOriginal
    makeEntry(0x9286, 7, userCommentPayload.length, userCommentOff), // UserComment
    exifNext,
  ]);

  // Build GPSIFD (tags sorted ascending: 0x0000, 0x0001, 0x0002, 0x0003, 0x0004, 0x0007, 0x000B, 0x001D)
  const gpsCountBuf = Buffer.alloc(2);
  gpsCountBuf.writeUInt16BE(gpsIfdCount, 0);
  const gpsNext = Buffer.alloc(4);
  const gpsIfdBuf = Buffer.concat([
    gpsCountBuf,
    makeEntry(0x0000, 1, 4, Buffer.from([2, 3, 0, 0])), // GPSVersionID 2.3.0.0
    makeEntry(0x0001, 2, 2, Buffer.from(`${latRef}\0\0\0`, 'ascii')), // GPSLatitudeRef
    makeEntry(0x0002, 5, 3, latRatOff), // GPSLatitude
    makeEntry(0x0003, 2, 2, Buffer.from(`${lngRef}\0\0\0`, 'ascii')), // GPSLongitudeRef
    makeEntry(0x0004, 5, 3, lngRatOff), // GPSLongitude
    makeEntry(0x0007, 5, 3, timeRatOff), // GPSTimeStamp
    makeEntry(0x000b, 5, 1, dopRatOff), // GPSDOP (accuracy meters)
    makeEntry(0x001d, 2, gpsDateBuf.length, gpsDateOff), // GPSDateStamp
    gpsNext,
  ]);

  const tiffPayload = Buffer.concat([tiffHeader, ifd0Buf, exifIfdBuf, gpsIfdBuf, ...dataChunks]);
  const exifHeader = Buffer.from('Exif\0\0', 'ascii');
  const app1Body = Buffer.concat([exifHeader, tiffPayload]);
  const app1Header = Buffer.alloc(4);
  app1Header.writeUInt16BE(0xffe1, 0);
  app1Header.writeUInt16BE(app1Body.length + 2, 2);

  return Buffer.concat([app1Header, app1Body]);
}

/**
 * Inserts a newly built EXIF APP1 segment right after the JPEG SOI (0xFF 0xD8) marker.
 */
export function embedExifIntoJpeg(jpegBuffer, geoMeta) {
  if (!jpegBuffer || jpegBuffer.length < 4) return { buffer: jpegBuffer, embedded: false };
  const isJpeg = jpegBuffer[0] === 0xff && jpegBuffer[1] === 0xd8;
  if (!isJpeg) return { buffer: jpegBuffer, embedded: false };

  const app1 = buildExifApp1Segment(geoMeta);
  if (!app1) return { buffer: jpegBuffer, embedded: false };

  const out = Buffer.concat([jpegBuffer.subarray(0, 2), app1, jpegBuffer.subarray(2)]);
  return { buffer: out, embedded: true };
}

/**
 * Lightweight reader to verify/parse CivicFix EXIF GPS coordinates from a JPEG buffer.
 * Supports Big-Endian ("MM") and Little-Endian ("II") TIFF IFDs.
 */
export function readGpsFromJpegExif(jpegBuffer) {
  if (!jpegBuffer || jpegBuffer.length < 16) return null;
  if (jpegBuffer[0] !== 0xff || jpegBuffer[1] !== 0xd8) return null;

  let offset = 2;
  while (offset + 4 < jpegBuffer.length) {
    if (jpegBuffer[offset] !== 0xff) break;
    const marker = jpegBuffer[offset + 1];
    if (marker === 0xda || marker === 0xd9) break;
    const segLen = jpegBuffer.readUInt16BE(offset + 2);
    if (marker === 0xe1 && jpegBuffer.subarray(offset + 4, offset + 10).toString('ascii') === 'Exif\0\0') {
      const tiffStart = offset + 10;
      const tiff = jpegBuffer.subarray(tiffStart, offset + 2 + segLen);
      if (tiff.length < 8) return null;
      const endian = tiff.subarray(0, 2).toString('ascii');
      const le = endian === 'II';
      const u16 = (b, o) => (le ? b.readUInt16LE(o) : b.readUInt16BE(o));
      const u32 = (b, o) => (le ? b.readUInt32LE(o) : b.readUInt32BE(o));

      const ifd0Off = u32(tiff, 4);
      if (ifd0Off + 2 > tiff.length) return null;
      const count0 = u16(tiff, ifd0Off);
      let gpsIfdOff = null;
      for (let i = 0; i < count0; i++) {
        const ent = ifd0Off + 2 + i * 12;
        if (ent + 12 > tiff.length) break;
        const tag = u16(tiff, ent);
        if (tag === 0x8825) {
          gpsIfdOff = u32(tiff, ent + 8);
        }
      }
      if (!gpsIfdOff || gpsIfdOff + 2 > tiff.length) return null;
      const gpsCount = u16(tiff, gpsIfdOff);
      let latRef = 'N';
      let lngRef = 'E';
      let lat = null;
      let lng = null;
      let accuracyMeters = null;
      let gpsDateStamp = null;

      const readDms = (valOff) => {
        if (valOff + 24 > tiff.length) return null;
        const d = u32(tiff, valOff) / (u32(tiff, valOff + 4) || 1);
        const m = u32(tiff, valOff + 8) / (u32(tiff, valOff + 12) || 1);
        const s = u32(tiff, valOff + 16) / (u32(tiff, valOff + 20) || 1);
        return Number((d + m / 60 + s / 3600).toFixed(6));
      };

      for (let i = 0; i < gpsCount; i++) {
        const ent = gpsIfdOff + 2 + i * 12;
        if (ent + 12 > tiff.length) break;
        const tag = u16(tiff, ent);
        const count = u32(tiff, ent + 4);
        const valOff = u32(tiff, ent + 8);
        if (tag === 0x0001) latRef = String.fromCharCode(tiff[ent + 8]);
        else if (tag === 0x0002) lat = readDms(valOff);
        else if (tag === 0x0003) lngRef = String.fromCharCode(tiff[ent + 8]);
        else if (tag === 0x0004) lng = readDms(valOff);
        else if (tag === 0x000b && valOff + 8 <= tiff.length) {
          accuracyMeters = Number((u32(tiff, valOff) / (u32(tiff, valOff + 4) || 1)).toFixed(2));
        } else if (tag === 0x001d && valOff + count <= tiff.length) {
          gpsDateStamp = tiff.subarray(valOff, valOff + count - 1).toString('ascii');
        }
      }

      if (lat !== null && lng !== null) {
        return {
          lat: latRef === 'S' ? -lat : lat,
          lng: lngRef === 'W' ? -lng : lng,
          accuracyMeters,
          gpsDateStamp,
        };
      }
      return null;
    }
    offset += 2 + segLen;
  }
  return null;
}
