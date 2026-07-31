// DOM elements
const dreamForm = document.getElementById('dreamForm');
const dreamText = document.getElementById('dreamText');
const submitBtn = document.getElementById('submitBtn');
const btnText = submitBtn.querySelector('.btn-text');
const btnLoading = submitBtn.querySelector('.btn-loading');
const dreamsContainer = document.getElementById('dreamsContainer');

// Load dreams on page load
document.addEventListener('DOMContentLoaded', loadDreams); 

// Form submission
dreamForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    
    const dream = dreamText.value.trim();
    if (!dream) return;

    // Clear previous errors
    clearErrorMessage();

    // Disable form while submitting
    submitBtn.disabled = true;
    btnText.style.display = 'none';
    btnLoading.style.display = 'inline';

    try {
        const response = await fetch('/api/dreams', {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
            },
            body: JSON.stringify({ dream_text: dream }),
        });


        if (!response.ok) {
            const data = await response.json().catch(() => ({}));
            showErrorMessage(data.error || 'Failed to process your dream. Please try again.');
            return;
        }
        
        // Clear form
        dreamText.value = '';
        
        // Reload dreams
        await loadDreams();

    } catch (error) {
        console.error('Error:', error);
        showErrorMessage('Network error. Please check your connection and try again.');
    } finally {
        // Re-enable form
        submitBtn.disabled = false;
        btnText.style.display = 'inline';
        btnLoading.style.display = 'none';
    }
});

// Load all dreams
async function loadDreams() {
    try {
        const response = await fetch('/api/dreams');
        if (!response.ok) {
            throw new Error('Failed to fetch dreams');
        }

        const dreams = await response.json();
        displayDreams(dreams);
    } catch (error) {
        console.error('Error:', error);
        dreamsContainer.innerHTML = '<p class="error">Failed to load dreams. Please refresh the page.</p>';
    }
}

const TRUNCATION_LENGTH = 300;

// Display dreams in the DOM
function displayDreams(dreams) {
    dreamsContainer.replaceChildren();

    if (dreams.length === 0) {
        const empty = document.createElement('p');
        empty.className = 'empty';
        empty.textContent = 'No dreams yet. Start by recording your first dream!';
        dreamsContainer.appendChild(empty);
        return;
    }

    dreamsContainer.append(...dreams.map(buildDreamCard));
}

// Build a single dream card.
//
// Text goes in via textContent/dataset rather than being concatenated into an
// HTML string. Interpretations are model output derived from user-submitted
// dream text, so treating either as markup would be a stored-XSS route — and
// an attribute-context one at that, which the old escaper did not cover
// because it left quotes unencoded.
function buildDreamCard(dream) {
    const interpretation = dream.interpretation ?? '';
    const shouldTruncate = interpretation.length > TRUNCATION_LENGTH;
    // Truncate the raw text, not an escaped copy — slicing escaped text can
    // cut an entity like `&amp;` in half.
    const truncated = shouldTruncate
        ? interpretation.substring(0, TRUNCATION_LENGTH) + '...'
        : interpretation;

    const card = document.createElement('div');
    card.className = 'dream-card';
    card.dataset.id = dream.id;

    const header = document.createElement('div');
    header.className = 'dream-header';

    const date = document.createElement('span');
    date.className = 'dream-date';
    date.textContent = formatDate(dream.created_at);

    const deleteBtn = document.createElement('button');
    deleteBtn.className = 'delete-btn';
    deleteBtn.textContent = 'Delete';
    deleteBtn.addEventListener('click', () => deleteDream(dream.id));

    header.append(date, deleteBtn);

    const text = document.createElement('div');
    text.className = 'dream-text';
    const label = document.createElement('strong');
    label.textContent = 'Dream:';
    text.append(label, ` ${dream.dream_text}`);

    const box = document.createElement('div');
    box.className = 'interpretation';

    const heading = document.createElement('h3');
    heading.textContent = '💭 Interpretation';

    const body = document.createElement('div');
    body.className = 'interpretation-text interpretation-expandable';
    body.dataset.full = interpretation;
    body.dataset.truncated = truncated;
    body.dataset.expanded = 'false';
    body.textContent = truncated;

    box.append(heading, body);

    if (shouldTruncate) {
        const readMore = document.createElement('button');
        readMore.className = 'read-more-btn';
        readMore.textContent = 'Read More';
        readMore.addEventListener('click', toggleInterpretation);
        box.appendChild(readMore);
    }

    card.append(header, text, box);
    return card;
}

// Delete a dream
async function deleteDream(id) {
    if (!confirm('Are you sure you want to delete this dream?')) {
        return;
    }

    try {
        const response = await fetch(`/api/dreams/${id}`, {
            method: 'DELETE',
        });

        if (!response.ok) {
            throw new Error('Failed to delete dream');
        }
        
        await loadDreams();
    } catch (error) {
        console.error('Error:', error);
    }
}
 
// Format date
function formatDate(dateString) {
    const date = new Date(dateString);
    return date.toLocaleDateString('en-US', {
        year: 'numeric',
        month: 'long',
        day: 'numeric',
        hour: '2-digit',
        minute: '2-digit'
    });
}

// Toggle interpretation expand/collapse
function toggleInterpretation(event) {
    event.preventDefault();
    const btn = event.target;
    const interpretationDiv = btn.previousElementSibling;
    const isExpanded = interpretationDiv.dataset.expanded === 'true';
    
    if (isExpanded) {
        interpretationDiv.textContent = interpretationDiv.dataset.truncated;
        interpretationDiv.dataset.expanded = 'false';
        btn.textContent = 'Read More';
    } else {
        interpretationDiv.textContent = interpretationDiv.dataset.full;
        interpretationDiv.dataset.expanded = 'true';
        btn.textContent = 'Read Less';
    }
}

// Show error message to user
function showErrorMessage(message) {
    const errorContainer = document.getElementById('errorContainer') || createErrorContainer();

    const alert = document.createElement('div');
    alert.className = 'error-alert';

    const label = document.createElement('strong');
    label.textContent = '⚠️ Error:';

    const close = document.createElement('button');
    close.className = 'close-error';
    close.textContent = '×';
    close.addEventListener('click', clearErrorMessage);

    alert.append(label, ` ${message} `, close);

    errorContainer.replaceChildren(alert);
    errorContainer.style.display = 'block';
}

// Clear error message
function clearErrorMessage() {
    const errorContainer = document.getElementById('errorContainer');
    if (errorContainer) {
        errorContainer.style.display = 'none';
        errorContainer.innerHTML = '';
    }
}

// Create error container if it doesn't exist
function createErrorContainer() {
    const container = document.createElement('div');
    container.id = 'errorContainer';
    container.style.display = 'none';
    const addDreamSection = document.querySelector('.add-dream');
    addDreamSection.parentNode.insertBefore(container, addDreamSection);
    return container;
}