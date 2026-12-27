import { beforeEach, describe, expect, it } from "vitest";
import { readOwnSongKeys, saveOwnSongKey } from "./own-song-keys";

describe("own song keys on this device", () => {
  beforeEach(() => window.localStorage.clear());

  it("should remember the last own key of each song", () => {
    saveOwnSongKey("first", "C");
    saveOwnSongKey("second", "G");
    saveOwnSongKey("first", "D");

    expect(readOwnSongKeys()).toEqual({ first: "D", second: "G" });
  });

  it("should read broken storage as nothing", () => {
    window.localStorage.setItem("own-song-keys", "{oops");

    expect(readOwnSongKeys()).toEqual({});
  });
});
