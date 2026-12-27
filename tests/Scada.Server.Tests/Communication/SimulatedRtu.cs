using System.Buffers.Binary;
using NModbus.IO;

namespace Scada.Server.Tests.Communication;

/// <summary>模擬 RTU 匯流排上的多個單元：檢查 CRC 與逾時設定，回應讀寫保持暫存器。</summary>
internal sealed class SimulatedRtu(Dictionary<byte, ushort> registers, List<byte> requests) : IStreamResource
{
    private byte[] response = [];
    private int position;

    public int InfiniteTimeout => -1;
    public int ReadTimeout { get; set; }
    public int WriteTimeout { get; set; }

    public void DiscardInBuffer()
    {
        response = [];
        position = 0;
    }

    public int Read(byte[] buffer, int offset, int count)
    {
        int length = Math.Min(count, response.Length - position);
        if (length == 0)
        {
            throw new TimeoutException("The simulated unit did not respond.");
        }
        response.AsSpan(position, length).CopyTo(buffer.AsSpan(offset, length));
        position += length;
        return length;
    }

    public void Write(byte[] buffer, int offset, int count)
    {
        ReadOnlySpan<byte> frame = buffer.AsSpan(offset, count);
        if (frame.Length != 8 || Checksum(frame[..^2]) != BinaryPrimitives.ReadUInt16LittleEndian(frame[^2..])
            || BinaryPrimitives.ReadUInt16BigEndian(frame[2..4]) != 0 || ReadTimeout <= 0)
        {
            throw new InvalidOperationException("Invalid Modbus RTU request.");
        }

        byte unit = frame[0];
        requests.Add(unit);
        if (!registers.TryGetValue(unit, out ushort current))
        {
            return;
        }

        switch (frame[1])
        {
            case 3:
                response = [unit, 3, 2, (byte)(current >> 8), (byte)current, 0, 0];
                BinaryPrimitives.WriteUInt16LittleEndian(response.AsSpan(^2), Checksum(response.AsSpan(..^2)));
                break;
            case 6:
                registers[unit] = BinaryPrimitives.ReadUInt16BigEndian(frame[4..6]);
                response = frame.ToArray();
                break;
            default:
                throw new InvalidOperationException("Unexpected Modbus function.");
        }
    }

    public void Dispose() { }

    private static ushort Checksum(ReadOnlySpan<byte> bytes)
    {
        ushort crc = 0xFFFF;
        foreach (byte value in bytes)
        {
            crc ^= value;
            for (int bit = 0; bit < 8; bit++)
            {
                crc = (ushort)((crc >> 1) ^ ((crc & 1) == 0 ? 0 : 0xA001));
            }
        }
        return crc;
    }
}
