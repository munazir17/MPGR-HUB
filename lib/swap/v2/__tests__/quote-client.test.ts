  it("falls back to V1 when the quote was prepared for a different wallet", async () => {
    activate(activatedResponse());
    expect(await requestSwapV2Quote(input, "0xb222222222222222222222222222222222222222" as Address, undefined, TOKENS)).toBeNull();
    mocks.v1Quote.mockResolvedValue({ id: "v1-wallet" });
    const p = await requestSwapQuoteWithV2(input, "0xb222222222222222222222222222222222222222" as Address, undefined, TOKENS);
    expect(p).toEqual({ id: "v1-wallet" });
  });
});
