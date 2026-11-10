//@ts-nocheck

class Draggable {
    /**
     * Macht ein Element per Drag & Drop verschiebbar.
     * @param {string} boxId - Die ID des gesamten Fensters
     */
    constructor(boxId) {
        this.box = document.getElementById(boxId);

        if (!this.box) return;

        // Startpositionen merken
        this.isDragging = false;
        this.startX = 0;
        this.startY = 0;
        this.boxStartX = 0;
        this.boxStartY = 0;

        // Event-Listener an die Anfasser-Leiste hängen
        this.box.addEventListener('mousedown', (e) => this.startDrag(e));

        // Die Bewegung und das Loslassen müssen ans Dokument gehängt werden, 
        // damit es auch klappt, wenn man die Maus sehr schnell bewegt!
        document.addEventListener('mousemove', (e) => this.drag(e));
        document.addEventListener('mouseup', () => this.stopDrag());
    }

    startDrag(e) {
        this.isDragging = true;

        this.startX = e.clientX;
        this.startY = e.clientY;

        this.boxStartX = this.box.offsetLeft;
        this.boxStartY = this.box.offsetTop;

        this.box.style.zIndex = 100;
    }

    drag(e) {
        if (!this.isDragging) return;
        e.preventDefault(); // Verhindert ungewolltes Markieren von Text

        const verschiebungX = e.clientX - this.startX;
        const verschiebungY = e.clientY - this.startY;

        // Neue Position der Box setzen
        this.box.style.left = `${this.boxStartX + verschiebungX}px`;
        this.box.style.top = `${this.boxStartY + verschiebungY}px`;

        window.dispatchEvent(new Event('resize'));
    }

    stopDrag() {
        if (this.isDragging) {
            this.isDragging = false;
            this.box.style.zIndex = 10;
        }
    }
}