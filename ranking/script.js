//@ts-nocheck

const customMenu = document.getElementById('custom-menu');
const container = document.getElementById('container');

let id = 0;

const input = "";

document.addEventListener('contextmenu', function (event) {
    event.preventDefault();

    customMenu.style.left = event.pageX + 'px';
    customMenu.style.top = event.pageY + 'px';
    customMenu.classList.remove('hidden');
});

document.addEventListener('click', (event) => {
    customMenu.classList.add('hidden');
});

let id_counter = 0

function createInput() {
    const id = `i-${id_counter}`;
    id_counter++;
    const html = `
        <div class="draggable-box" id="gate-${id}" style="top: 50%; left: 50%;">
            <input type="text">
        </div>
    `;
    container.insertAdjacentHTML("beforeend", html);
    new Draggable(`gate-${id}`);
}

function download() {
    downloadFile(container.innerHTML);
}

function downloadFile(data, filename, mimeType = 'application/json') {
    // Blob mit dem passenden MIME-Type erstellen
    const blob = new Blob([data], { type: mimeType });

    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;

    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
}

async function readJsonFile(file) {
    return await new Promise((resolve, reject) => {
        const reader = new FileReader();

        reader.onload = (e) => {
            try {
                // JSDoc-Typkonvertierung beibehalten
                const data = JSON.parse(e.target.result);
                resolve(data); // Übergibt die Daten an das Promise
            } catch (error) {
                reject(new Error("Ungültiges JSON-Format: " + error.message));
            }
        };

        reader.onerror = () => reject(reader.error);
        reader.readAsText(file); // Startet den Lesevorgang
    });
}