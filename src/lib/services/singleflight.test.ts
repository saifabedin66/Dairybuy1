import { describe, expect, it } from "vitest";
import { singleFlight } from "@/lib/services/singleflight";

describe("singleFlight", () => {
  it("shares one pending operation across concurrent callers with the same key", async () => {
    let calls = 0;
    let release!: (value: string) => void;
    const task = () => {
      calls += 1;
      return new Promise<string>((resolve) => {
        release = resolve;
      });
    };

    const first = singleFlight("catalogue:all", task);
    const second = singleFlight("catalogue:all", task);
    const third = singleFlight("catalogue:all", task);

    expect(calls).toBe(0);
    await Promise.resolve();
    expect(calls).toBe(1);

    release("shared");
    await expect(Promise.all([first, second, third])).resolves.toEqual([
      "shared",
      "shared",
      "shared",
    ]);
  });

  it("allows a later operation after the previous operation settles", async () => {
    let calls = 0;
    const task = async () => {
      calls += 1;
      return calls;
    };

    await expect(singleFlight("catalogue:all", task)).resolves.toBe(1);
    await expect(singleFlight("catalogue:all", task)).resolves.toBe(2);
  });

  it("clears a rejected operation so a later caller can retry", async () => {
    let calls = 0;
    const task = async () => {
      calls += 1;
      if (calls === 1) throw new Error("temporary failure");
      return "recovered";
    };

    await expect(singleFlight("catalogue:all", task)).rejects.toThrow("temporary failure");
    await expect(singleFlight("catalogue:all", task)).resolves.toBe("recovered");
    expect(calls).toBe(2);
  });

  it("does not share work across different keys", async () => {
    let calls = 0;
    const task = async () => {
      calls += 1;
      return calls;
    };

    const [catalogue, milk] = await Promise.all([
      singleFlight("catalogue:all", task),
      singleFlight("milk:all", task),
    ]);

    expect(calls).toBe(2);
    expect([catalogue, milk]).toEqual([1, 2]);
  });
});
