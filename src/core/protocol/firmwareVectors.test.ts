import header from '../../../firmware/dummy_ble/protocol_vectors.h?raw';
import vectors from '../../../docs/protocol-vectors.json';

// The dummy firmware self-tests against firmware/dummy_ble/protocol_vectors.h, generated
// from docs/protocol-vectors.json. This fails if the header is stale: run
// `npm run firmware:vectors`.

const cBytes = (hex: string) =>
  hex.trim()
    ? hex
        .trim()
        .split(/\s+/)
        .map((b) => `0x${b}`)
        .join(', ')
    : '0';

describe('firmware protocol_vectors.h', () => {
  it('holds every packet vector with the same bytes', () => {
    for (const p of vectors.packets) {
      expect(header).toContain(`{"${p.name}", {`);
      expect(header).toContain(`{${cBytes(p.hex)}}}`);
    }
    expect(header).toContain(`SKO_PACKET_VECTOR_COUNT = ${vectors.packets.length};`);
  });

  it('holds every valid and invalid command vector', () => {
    for (const c of [...vectors.commands, ...vectors.invalidCommands]) {
      expect(header).toContain(
        `{"${c.name}", ${c.hex.trim() ? c.hex.trim().split(/\s+/).length : 0}, {${cBytes(c.hex)}}`,
      );
    }
    expect(header).toContain(
      `SKO_COMMAND_VECTOR_COUNT = ${vectors.commands.length + vectors.invalidCommands.length};`,
    );
  });

  it('holds every status vector', () => {
    for (const s of vectors.status) expect(header).toContain(JSON.stringify(s.json));
  });
});
