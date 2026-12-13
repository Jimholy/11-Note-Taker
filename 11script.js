console.log("Connected")

document.addEventListener('DOMContentLoaded', () => {
    const dictionary = new CustomDictionary();
    const noteInput = document.getElementById('note-input');
    const checkBtn = document.getElementById('check-btn');
    const output = document.getElementById('dictionary-output');
    const addWordInput = document.getElementById('add-word-input');
    const addWordBtn = document.getElementById('add-word-btn');

    const SCRIPT_COLORS = {
        english: '#0d6efd',
        chinese: '#d63384',
        hangul: '#198754',
    };

    function renderCheck() {
        const results = dictionary.checkText(noteInput.value);
        output.innerHTML = '';
        results.forEach((token) => {
            const span = document.createElement('span');
            span.textContent = token.text + ' ';
            span.style.color = SCRIPT_COLORS[token.script] || 'inherit';
            if (!token.known) {
                span.style.textDecoration = 'underline wavy red';
                span.title = token.suggestions.length
                    ? `Unknown (${token.script}). Suggestions: ${token.suggestions.join(', ')}`
                    : `Unknown (${token.script})`;
            }
            output.appendChild(span);
        });
    }

    checkBtn.addEventListener('click', renderCheck);

    addWordBtn.addEventListener('click', () => {
        const word = addWordInput.value.trim();
        if (!word) return;
        dictionary.addWord(word);
        addWordInput.value = '';
        renderCheck();
    });
});
