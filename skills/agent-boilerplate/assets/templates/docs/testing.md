# Testing

Every fix needs proof. Not every fix needs a new test.

**Proof** shows that this change works: a flow that fails on the old code, a command before and after, a log. It goes in the
pull request and can then be deleted. `Tests kept: none` is a normal answer.

**A test stays** only when both are true:

1. It catches a realistic mistake that types, the linter, the guards and the existing tests miss.
2. People would notice the mistake, or it touches money, access, private data or data loss.

- Add a case to an existing test before you write a new one, and a new one before a new file.
- Test the real code with as few stand-ins as possible. Replace only what leaves the machine, costs money or is random.
- A test that only repeats what the code says catches nothing.
- Wait for the work, never for the clock: no sleeps, no retries, no longer timeouts. A flaky test is fixed or deleted.
- When events can overlap, let a property-based test choose the order, with a fixed seed.
