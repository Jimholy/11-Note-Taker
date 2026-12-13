// Custom multi-script dictionary: English, Chinese (Hanzi), Hangul (Korean).
// Works standalone in the browser (window.CustomDictionary) or under Node (module.exports).

(function (root) {
    'use strict';

    // ---- Script detection -------------------------------------------------

    const SCRIPT_RANGES = {
        hangul: [
            [0xac00, 0xd7a3], // Hangul syllables (precomposed)
            [0x1100, 0x11ff], // Hangul Jamo
            [0x3130, 0x318f], // Hangul Compatibility Jamo
        ],
        chinese: [
            [0x4e00, 0x9fff], // CJK Unified Ideographs
            [0x3400, 0x4dbf], // CJK Extension A
            [0xf900, 0xfaff], // CJK Compatibility Ideographs
        ],
        english: [
            [0x0041, 0x005a], // A-Z
            [0x0061, 0x007a], // a-z
        ],
    };

    function detectScript(char) {
        const code = char.codePointAt(0);
        for (const script in SCRIPT_RANGES) {
            for (const [start, end] of SCRIPT_RANGES[script]) {
                if (code >= start && code <= end) return script;
            }
        }
        return 'other';
    }

    // ---- Hangul jamo decomposition -----------------------------------------
    // Precomposed syllables decompose to (lead, vowel, tail) so distance can be
    // measured phonetically instead of treating whole syllables as atomic.

    const HANGUL_BASE = 0xac00;
    const LEAD_COUNT = 19;
    const VOWEL_COUNT = 21;
    const TAIL_COUNT = 28;

    function decomposeSyllable(char) {
        const code = char.codePointAt(0) - HANGUL_BASE;
        if (code < 0 || code >= LEAD_COUNT * VOWEL_COUNT * TAIL_COUNT) return null;
        const lead = Math.floor(code / (VOWEL_COUNT * TAIL_COUNT));
        const vowel = Math.floor((code % (VOWEL_COUNT * TAIL_COUNT)) / TAIL_COUNT);
        const tail = code % TAIL_COUNT;
        return [lead, 100 + vowel, 200 + tail]; // offset so lead/vowel/tail indices never collide
    }

    function toJamoUnits(word) {
        const units = [];
        for (const char of word) {
            const decomposed = decomposeSyllable(char);
            if (decomposed) units.push(...decomposed);
            else units.push(char.codePointAt(0));
        }
        return units;
    }

    // ---- Generic Levenshtein distance over arbitrary "unit" arrays --------

    function levenshtein(a, b) {
        const rows = a.length + 1;
        const cols = b.length + 1;
        const dist = Array.from({ length: rows }, (_, i) => [i, ...new Array(cols - 1).fill(0)]);
        for (let j = 0; j < cols; j++) dist[0][j] = j;
        for (let i = 1; i < rows; i++) {
            for (let j = 1; j < cols; j++) {
                const cost = a[i - 1] === b[j - 1] ? 0 : 1;
                dist[i][j] = Math.min(
                    dist[i - 1][j] + 1,
                    dist[i][j - 1] + 1,
                    dist[i - 1][j - 1] + cost
                );
            }
        }
        return dist[rows - 1][cols - 1];
    }

    function scriptDistance(script, a, b) {
        if (script === 'hangul') return levenshtein(toJamoUnits(a), toJamoUnits(b));
        return levenshtein(Array.from(a), Array.from(b));
    }

    // ---- Tokenization -------------------------------------------------------

    function runsByScript(text) {
        const runs = [];
        let current = '';
        let currentScript = null;
        for (const char of text) {
            const script = detectScript(char);
            if (script === currentScript) {
                current += char;
            } else {
                if (current && currentScript !== 'other') runs.push({ text: current, script: currentScript });
                current = char;
                currentScript = script;
            }
        }
        if (current && currentScript !== 'other') runs.push({ text: current, script: currentScript });
        return runs;
    }

    // Chinese has no spaces between words, so a run of hanzi is segmented with
    // forward maximum matching against known dictionary words.
    function segmentChinese(run, knownWords, maxWordLength) {
        const tokens = [];
        let i = 0;
        while (i < run.length) {
            let matched = null;
            for (let len = Math.min(maxWordLength, run.length - i); len >= 2; len--) {
                const candidate = run.slice(i, i + len);
                if (knownWords.has(candidate)) {
                    matched = candidate;
                    break;
                }
            }
            if (matched) {
                tokens.push(matched);
                i += matched.length;
            } else {
                tokens.push(run[i]);
                i += 1;
            }
        }
        return tokens;
    }

    function tokenize(text, dictionary) {
        const tokens = [];
        for (const run of runsByScript(text)) {
            if (run.script === 'chinese') {
                for (const word of segmentChinese(run.text, dictionary.words.chinese, dictionary.maxChineseWordLength)) {
                    tokens.push({ text: word, script: 'chinese' });
                }
            } else if (run.script === 'hangul') {
                // Hangul is space-delimited by eojeol; a run is already one word/phrase.
                tokens.push({ text: run.text, script: 'hangul' });
            } else {
                tokens.push({ text: run.text.toLowerCase(), script: 'english' });
            }
        }
        return tokens;
    }

    // ---- Seed word lists (small demo sets; extend with a real corpus) -----

    const SEED_WORDS = {
        english: ['hello', 'world', 'note', 'dictionary', 'meeting', 'project', 'today', 'schedule'],
        chinese: ['你好', '谢谢', '电脑', '手机', '学习', '中国', '朋友', '老师', '会议', '笔记'],
        hangul: ['안녕하세요', '감사합니다', '컴퓨터', '사랑', '친구', '학교', '한국어', '회의', '노트'],
    };

    // ---- CustomDictionary -----------------------------------------------

    class CustomDictionary {
        constructor(options = {}) {
            this.storageKey = options.storageKey || 'customDictionary';
            this.maxChineseWordLength = options.maxChineseWordLength || 4;
            this.suggestionThreshold = options.suggestionThreshold || 2;

            this.words = { english: new Set(), chinese: new Set(), hangul: new Set() };
            const seed = options.seedWords || SEED_WORDS;
            for (const script of Object.keys(this.words)) {
                (seed[script] || []).forEach((w) => this.words[script].add(w));
            }
            this._load();
        }

        _scriptOf(word) {
            const firstChar = Array.from(word)[0] || '';
            const script = detectScript(firstChar);
            return script === 'other' ? 'english' : script;
        }

        _normalize(word, script) {
            return script === 'english' ? word.toLowerCase() : word;
        }

        addWord(word, script) {
            script = script || this._scriptOf(word);
            if (!this.words[script]) throw new Error(`Unsupported script: ${script}`);
            this.words[script].add(this._normalize(word, script));
            this._persist();
        }

        removeWord(word, script) {
            script = script || this._scriptOf(word);
            this.words[script]?.delete(this._normalize(word, script));
            this._persist();
        }

        contains(word, script) {
            script = script || this._scriptOf(word);
            return !!this.words[script]?.has(this._normalize(word, script));
        }

        suggest(word, limit = 5) {
            const script = this._scriptOf(word);
            const normalized = this._normalize(word, script);
            const candidates = [...this.words[script]]
                .map((candidate) => ({ candidate, distance: scriptDistance(script, normalized, candidate) }))
                .filter((c) => c.distance > 0 && c.distance <= this.suggestionThreshold)
                .sort((a, b) => a.distance - b.distance)
                .slice(0, limit)
                .map((c) => c.candidate);
            return candidates;
        }

        // Scans free text and reports tokens not found in the dictionary,
        // with per-script suggestions -- e.g. for "unknown word" highlighting.
        checkText(text) {
            const results = [];
            let cursor = 0;
            for (const token of tokenize(text, this)) {
                const start = text.indexOf(token.text, cursor);
                const end = start >= 0 ? start + token.text.length : cursor;
                cursor = end;
                const known = this.contains(token.text, token.script);
                results.push({
                    text: token.text,
                    script: token.script,
                    start,
                    end,
                    known,
                    suggestions: known ? [] : this.suggest(token.text),
                });
            }
            return results;
        }

        export() {
            return JSON.stringify({
                english: [...this.words.english],
                chinese: [...this.words.chinese],
                hangul: [...this.words.hangul],
            });
        }

        import(json) {
            const parsed = JSON.parse(json);
            for (const script of Object.keys(this.words)) {
                (parsed[script] || []).forEach((w) => this.words[script].add(w));
            }
            this._persist();
        }

        _persist() {
            if (typeof localStorage === 'undefined') return;
            try {
                localStorage.setItem(this.storageKey, this.export());
            } catch (_) {
                // storage unavailable/full -- dictionary stays in-memory only
            }
        }

        _load() {
            if (typeof localStorage === 'undefined') return;
            const raw = localStorage.getItem(this.storageKey);
            if (raw) this.import(raw);
        }
    }

    const api = { CustomDictionary, detectScript, tokenize, levenshtein, scriptDistance };

    if (typeof module !== 'undefined' && module.exports) {
        module.exports = api;
    } else {
        root.CustomDictionary = CustomDictionary;
        root.dictionaryUtils = api;
    }
})(typeof window !== 'undefined' ? window : globalThis);
