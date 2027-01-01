import {describe, expect, it} from "vitest";
import {
    canonicalTrigger,
    formatTrigger,
    getDiagnostics,
    parseKeybind,
    parseTrigger
} from "./keybinds";

describe("parseKeybind", () => {
    it("parses '+' key with modifiers", () => {
        const parsed = parseKeybind("ctrl++=ignore");

        expect(parsed.error).toEqual([]);
        expect(parsed.trigger?.steps).toEqual([{key: "+", modifiers: ["ctrl"]}]);
        expect(parsed.action).toBe("ignore");
    });

    it("parses '+' key without modifiers", () => {
        const parsed = parseKeybind("+=ignore");

        expect(parsed.error).toEqual([]);
        expect(parsed.trigger?.steps).toEqual([{key: "+", modifiers: []}]);
        expect(parsed.action).toBe("ignore");
    });

    it("keeps incomplete triggers invalid", () => {
        const parsed = parseKeybind("ctrl+=ignore");

        expect(parsed.error).toContain("invalid trigger format");
    });

    it("supports ghostty-style physical keys", () => {
        const parsed = parseKeybind("super+physical:five=goto_tab:5");

        expect(parsed.error).toEqual([]);
        expect(parsed.trigger?.steps).toEqual([{key: "physical:five", modifiers: ["super"]}]);
        expect(parsed.action).toBe("goto_tab");
        expect(parsed.args).toBe("5");
    });

    it("normalizes modifier aliases", () => {
        const parsed = parseKeybind("command+option+control+a=ignore");

        expect(parsed.error).toEqual([]);
        expect(parsed.trigger?.steps).toEqual([{key: "a", modifiers: ["super", "alt", "ctrl"]}]);
    });

    it("rejects unknown actions", () => {
        const parsed = parseKeybind("ctrl+a=does_not_exist");

        expect(parsed.error).toContain("unknown action 'does_not_exist'");
    });

    it("rejects arguments on no-argument actions", () => {
        const parsed = parseKeybind("ctrl+a=paste_from_clipboard:oops");

        expect(parsed.error).toContain("'paste_from_clipboard' does not take arguments");
    });

    it("validates enum action arguments", () => {
        const parsed = parseKeybind("ctrl+a=copy_to_clipboard:invalid");

        expect(parsed.error).toContain("Invalid value for 'copy_to_clipboard': 'invalid'");
    });

    it("validates number action arguments", () => {
        const parsed = parseKeybind("ctrl+equal=increase_font_size:nope");

        expect(parsed.error).toContain("'increase_font_size' expects a number, got 'nope'");
    });

    it("validates integer action arguments", () => {
        const parsed = parseKeybind("ctrl+arrow_up=jump_to_prompt:1.5");

        expect(parsed.error).toContain("'jump_to_prompt' expects an integer, got '1.5'");
    });

    it("validates resize action arguments", () => {
        const parsed = parseKeybind("ctrl+arrow_left=resize_split:diagonal,10");

        expect(parsed.error).toContain("'resize_split' direction must be up, down, left, right");
    });

    it("requires explicit search argument separator", () => {
        const parsed = parseKeybind("ctrl+f=search");

        expect(parsed.error).toContain("'search' requires arguments");
    });

    it("allows empty search text when separator is present", () => {
        const parsed = parseKeybind("ctrl+f=search:");

        expect(parsed.error).toEqual([]);
    });

    it("validates non-negative scroll_to_row", () => {
        const parsed = parseKeybind("ctrl+home=scroll_to_row:-1");

        expect(parsed.error).toContain("'scroll_to_row' expects a non-negative integer, got '-1'");
    });

    it("validates minimum value goto_tab", () => {
        const parsed = parseKeybind("ctrl+home=goto_tab:0");

        expect(parsed.error).toContain("'goto_tab' expects an integer >= 1, got '0'");
    });

    it("validates non-negative resize_split offset", () => {
        const parsed = parseKeybind("ctrl+arrow_left=resize_split:left,-10");

        expect(parsed.error).toContain("'resize_split' requires a non-negative integer offset");
    });

    it("rejects global/all sequences", () => {
        const parsed = parseKeybind("global:ctrl+a>ctrl+b=ignore");

        expect(parsed.error).toContain("global/all keybinds cannot be sequences");
    });

    it("rejects invalid modifiers", () => {
        const parsed = parseKeybind("meh+a=ignore");

        expect(parsed.error).toContain("invalid modifier 'meh'");
    });

    it("rejects too many modifiers", () => {
        const parsed = parseKeybind("ctrl+alt+super+shift+meh+a=ignore");

        expect(parsed.error).toContain("too many modifiers");
    });

    it("rejects malformed keybinds missing '='", () => {
        const parsed = parseKeybind("ctrl+a");

        expect(parsed.error).toContain("missing '=' between trigger and action");
    });

    it("supports W3C key codes and normalizes them", () => {
        const parsed = parseKeybind("ctrl+KeyA=ignore");

        expect(parsed.error).toEqual([]);
        expect(parsed.trigger?.steps).toEqual([{key: "key_a", modifiers: ["ctrl"]}]);
    });

    it("supports additional W3C key code forms", () => {
        const parsed = parseKeybind("super+ArrowUp=jump_to_prompt:-1");

        expect(parsed.error).toEqual([]);
        expect(parsed.trigger?.steps).toEqual([{key: "arrow_up", modifiers: ["super"]}]);
        expect(parsed.action).toBe("jump_to_prompt");
        expect(parsed.args).toBe("-1");
    });
});

describe("parseTrigger", () => {
    it("parses prefixes and sequences", () => {
        const parsed = parseTrigger("global:unconsumed:ctrl+a>shift+b");

        expect(parsed).toEqual({
            prefixes: ["global", "unconsumed"],
            steps: [
                {key: "a", modifiers: ["ctrl"]},
                {key: "b", modifiers: ["shift"]}
            ]
        });
    });

    it("ignores trigger whitespace", () => {
        const parsed = parseTrigger("  ctrl + a  >  shift + b  ");

        expect(parsed?.steps).toEqual([
            {key: "a", modifiers: ["ctrl"]},
            {key: "b", modifiers: ["shift"]}
        ]);
    });

    it("rejects malformed chained steps", () => {
        expect(parseTrigger("ctrl+a>")).toBeNull();
        expect(parseTrigger("ctrl+a>>shift+b")).toBeNull();
        expect(parseTrigger(">ctrl+a")).toBeNull();
    });
});

describe("canonicalTrigger and formatTrigger", () => {
    it("normalizes modifier ordering for canonical keys", () => {
        const a = parseKeybind("super+ctrl+a=ignore").trigger;
        const b = parseKeybind("ctrl+super+a=ignore").trigger;

        expect(a).toBeTruthy();
        expect(b).toBeTruthy();
        expect(canonicalTrigger(a!)).toBe(canonicalTrigger(b!));
    });

    it("formats trigger from parsed values", () => {
        const trigger = parseKeybind("unconsumed:ctrl+shift+arrow_up=ignore").trigger;

        expect(trigger).toBeTruthy();
        expect(formatTrigger(trigger!)).toBe("unconsumed:ctrl+shift+arrow_up");
    });

    it("round-trips complex ghostty-style trigger formatting", () => {
        const source = "global:performable:super+physical:five>ctrl+shift+arrow_down=goto_tab:5";
        const parsed = parseKeybind(source);

        expect(parsed.error).toContain("global/all keybinds cannot be sequences");
        expect(parsed.trigger).toBeTruthy();

        const formatted = formatTrigger(parsed.trigger!);
        expect(formatted).toBe("global:performable:super+physical:five>ctrl+shift+arrow_down");

        const reparsed = parseTrigger(formatted);
        expect(reparsed).toBeTruthy();
        expect(canonicalTrigger(reparsed!)).toBe(canonicalTrigger(parsed.trigger!));
    });

    it("round-trips modifier aliases and canonicalizes order", () => {
        const source = "unconsumed:command+option+control+a=ignore";
        const parsed = parseKeybind(source);

        expect(parsed.error).toEqual([]);
        expect(parsed.trigger).toBeTruthy();

        const formatted = formatTrigger(parsed.trigger!);
        expect(formatted).toBe("unconsumed:alt+ctrl+super+a");

        const reparsed = parseTrigger(formatted);
        expect(reparsed).toBeTruthy();
        expect(canonicalTrigger(reparsed!)).toBe(canonicalTrigger(parsed.trigger!));
    });

    it("round-trips '+' key with modifiers", () => {
        const parsed = parseKeybind("ctrl++=ignore");

        expect(parsed.error).toEqual([]);
        expect(parsed.trigger).toBeTruthy();

        const formatted = formatTrigger(parsed.trigger!);
        expect(formatted).toBe("ctrl++");

        const reparsed = parseTrigger(formatted);
        expect(reparsed).toBeTruthy();
        expect(reparsed?.steps).toEqual([{key: "+", modifiers: ["ctrl"]}]);
    });
});

describe("getDiagnostics", () => {
    it("marks duplicates based on canonical trigger", () => {
        const diagnostics = getDiagnostics([
            "ctrl+super+a=ignore",
            "super+ctrl+a=ignore",
            "ctrl+b=ignore"
        ]);

        expect(diagnostics[0]?.duplicate).toBe(true);
        expect(diagnostics[1]?.duplicate).toBe(true);
        expect(diagnostics[2]?.duplicate).toBe(false);
        expect(diagnostics[0]?.status).toBe("ok");
    });

    it("marks invalid entries and keeps canonical blank when trigger fails", () => {
        const diagnostics = getDiagnostics(["ctrl+=ignore"]);

        expect(diagnostics[0]?.status).toBe("invalid");
        expect(diagnostics[0]?.canonical).toBe("");
        expect(diagnostics[0]?.errors).toContain("invalid trigger format");
    });

    it("treats W3C and ghostty key names as duplicate bindings", () => {
        const diagnostics = getDiagnostics(["ctrl+KeyA=ignore", "ctrl+key_a=ignore"]);

        expect(diagnostics[0]?.duplicate).toBe(true);
        expect(diagnostics[1]?.duplicate).toBe(true);
        expect(diagnostics[0]?.canonical).toBe("ctrl+key_a");
    });
});

describe("key tables", () => {
    it("parses a binding inside a key table", () => {
        const parsed = parseKeybind("foo/ctrl+a=new_window");

        expect(parsed.error).toEqual([]);
        expect(parsed.table).toBe("foo");
        expect(parsed.tableClear).toBeUndefined();
        expect(parsed.trigger?.steps).toEqual([{key: "a", modifiers: ["ctrl"]}]);
        expect(parsed.action).toBe("new_window");
    });

    it("supports prefixes and sequences inside a key table", () => {
        const prefixed = parseKeybind("foo/global:ctrl+a=new_window");

        expect(prefixed.error).toEqual([]);
        expect(prefixed.table).toBe("foo");
        expect(prefixed.trigger?.prefixes).toEqual(["global"]);

        const sequence = parseKeybind("foo/ctrl+a>ctrl+b=new_window");

        expect(sequence.error).toEqual([]);
        expect(sequence.table).toBe("foo");
        expect(sequence.trigger?.steps).toEqual([
            {key: "a", modifiers: ["ctrl"]},
            {key: "b", modifiers: ["ctrl"]}
        ]);
    });

    it("parses a table clear entry", () => {
        const parsed = parseKeybind("foo/");

        expect(parsed.error).toEqual([]);
        expect(parsed.table).toBe("foo");
        expect(parsed.tableClear).toBe(true);
        expect(parsed.trigger).toBeUndefined();
    });

    it("keeps slash-key bindings in the default table", () => {
        const parsed = parseKeybind("ctrl+/=ignore");

        expect(parsed.error).toEqual([]);
        expect(parsed.table).toBeUndefined();
        expect(parsed.trigger?.steps).toEqual([{key: "/", modifiers: ["ctrl"]}]);
    });

    it("rejects table bindings without a trigger or action", () => {
        expect(parseKeybind("foo/ctrl+a").error).toContain("missing '=' between trigger and action");
        expect(parseKeybind("foo/=ignore").error).toContain("trigger or action missing");
    });

    it("scopes duplicate diagnostics to the table", () => {
        const diagnostics = getDiagnostics([
            "ctrl+a=ignore",
            "foo/ctrl+a=ignore",
            "bar/ctrl+a=ignore",
            "foo/ctrl+b=ignore",
            "foo/ctrl+b=new_tab"
        ]);

        expect(diagnostics.map((d) => d.duplicate)).toEqual([false, false, false, true, true]);
        expect(diagnostics[1]?.canonical).toBe("foo/ctrl+a");
    });

    it("treats table clear entries as valid and never duplicate", () => {
        const diagnostics = getDiagnostics(["foo/", "foo/"]);

        expect(diagnostics.map((d) => d.status)).toEqual(["ok", "ok"]);
        expect(diagnostics.map((d) => d.duplicate)).toEqual([false, false]);
    });
});
