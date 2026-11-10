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