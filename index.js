
const processes = [];

let nextPID = 1;

// AFHS configuration
const AGING_INTERVAL = 5;
const MAX_AGING_LEVEL = 10;
const MIN_QUANTUM = 3;
const MAX_QUANTUM = 8;

// Process input
const processForm = document.getElementById("processForm");

processForm.addEventListener("submit", function (e) {
    e.preventDefault();

    const arrival = Number(document.getElementById("arrival").value);
    const burst = Number(document.getElementById("burst").value);
    const priority = Number(document.getElementById("priority").value);

    if (
        !Number.isInteger(arrival) ||
        !Number.isInteger(burst) ||
        !Number.isInteger(priority) ||
        arrival < 0 ||
        burst <= 0 ||
        priority < 1 ||
        priority > 10
    ) {
        alert("Enter valid integer values.");
        return;
    }

    processes.push({
        pid: nextPID++,
        arrival,
        burst,
        priority
    });

    renderProcesses();
    processForm.reset();

    document.getElementById("arrival").value = 0;
    document.getElementById("burst").value = 5;
    document.getElementById("priority").value = 5;
});


// Display input processes
function renderProcesses() {
    const table = document.getElementById("processTable");

    table.innerHTML = "";

    processes.forEach(p => {
        const row = document.createElement("tr");

        [ `P${p.pid}`, p.arrival, p.burst, p.priority ]
            .forEach(value => {
                const cell = document.createElement("td");
                cell.textContent = value;
                row.appendChild(cell);
            });

        table.appendChild(row);
    });
}


// Process waiting time at the current time
function getWaitingTime(p, time) {
    return time - p.arrival - (p.burst - p.remaining);
}


// Determine whether a process is interactive
function isInteractive(p) {
    return p.burst <= 4;
}


// Calculate dynamic priority score
function calculateScore(p, time) {

    const waiting = Math.max(0, getWaitingTime(p, time));

    const aging = Math.min(
        MAX_AGING_LEVEL,
        Math.floor(waiting / AGING_INTERVAL)
    );

    const interactiveBonus = isInteractive(p) ? 5 : 0;

    return (
        p.priority * 3 +
        aging * 2 +
        interactiveBonus
    );
}


// Calculate adaptive time quantum
function calculateQuantum(p, time) {

    const waiting = Math.max(0, getWaitingTime(p, time));

    // Processes that have waited long enough
    // receive a larger quantum for fair execution.
    if (waiting >= AGING_INTERVAL * MAX_AGING_LEVEL) {
        return MAX_QUANTUM;
    }

    // Interactive processes
    if (isInteractive(p)) {
        return MIN_QUANTUM;
    }

    // Ordinary processes
    if (p.burst <= 10) {
        return 5;
    }

    // CPU-intensive processes
    return MAX_QUANTUM;
}


// Select the best process
function selectProcess(ready, time) {

    return [...ready].sort((a, b) => {

        const scoreA = calculateScore(a, time);
        const scoreB = calculateScore(b, time);

        // Highest score first
        if (scoreA !== scoreB) {
            return scoreB - scoreA;
        }

        // Tie: shortest remaining time
        if (a.remaining !== b.remaining) {
            return a.remaining - b.remaining;
        }

        // Tie: earliest arrival
        return a.arrival - b.arrival;
    })[0];
}


// Add or merge Gantt chart segments
function addSegment(chart, pid, start, end) {

    if (end <= start) return;

    const last = chart[chart.length - 1];

    if (
        last &&
        last.pid === pid &&
        last.end === start
    ) {
        last.end = end;
    } else {
        chart.push({ pid, start, end });
    }
}


// Main AFHS scheduler
function runAFHS() {

    if (processes.length === 0) {
        alert("Add processes first.");
        return;
    }

    // Create independent simulation copies
    const jobs = processes.map(p => ({
        ...p,
        remaining: p.burst,
        firstStart: null,
        finish: null
    }));

    const chart = [];

    let time = 0;
    let completed = 0;
    let previousPID = null;
    let contextSwitches = 0;
    let busyTime = 0;

    while (completed < jobs.length) {

        // Processes that have arrived and are not completed
        let ready = jobs.filter(p =>
            p.arrival <= time && p.remaining > 0
        );

        // Handle CPU idle time
        if (ready.length === 0) {

            const nextArrival = Math.min(
                ...jobs
                    .filter(p => p.remaining > 0)
                    .map(p => p.arrival)
            );

            addSegment(chart, "IDLE", time, nextArrival);

            time = nextArrival;
            previousPID = null;

            continue;
        }

        // Select process
        const selected = selectProcess(ready, time);

        const selectedPID = selected.pid;

        // Count switches between processes
        if (
            previousPID !== null &&
            previousPID !== selectedPID
        ) {
            contextSwitches++;
        }

        // First execution time
        if (selected.firstStart === null) {
            selected.firstStart = time;
        }

        // Adaptive quantum
        let quantum = calculateQuantum(selected, time);

        // Run one time unit at a time
        // allowing urgent interactive arrivals
        // to interrupt the current process.
        let executed = 0;

        while (
            executed < quantum &&
            selected.remaining > 0
        ) {

            selected.remaining--;
            time++;
            executed++;
            busyTime++;

            // Check for urgent interactive arrivals
            if (selected.remaining > 0) {

                const newlyArrived = jobs.filter(p =>
                    p.remaining > 0 &&
                    p.arrival === time &&
                    p.pid !== selected.pid &&
                    isInteractive(p)
                );

                if (newlyArrived.length > 0) {

                    const bestUrgent = selectProcess(
                        newlyArrived,
                        time
                    );

                    if (
                        calculateScore(bestUrgent, time) >
                        calculateScore(selected, time)
                    ) {
                        break;
                    }
                }
            }
        }

        addSegment(
            chart,
            selectedPID,
            time - executed,
            time
        );

        // Completion
        if (selected.remaining === 0) {
            selected.finish = time;
            completed++;
        }

        previousPID = selectedPID;
    }

    // Calculate metrics
    const results = jobs.map(p => {

        const turnaround = p.finish - p.arrival;

        const waiting = turnaround - p.burst;

        const response = p.firstStart - p.arrival;

        return {
            pid: p.pid,
            arrival: p.arrival,
            burst: p.burst,
            priority: p.priority,
            start: p.firstStart,
            finish: p.finish,
            waiting,
            turnaround,
            response
        };
    });

    displayResults(
        results,
        chart,
        contextSwitches,
        busyTime,
        time
    );
}


// Display Gantt chart and metrics
function displayResults(
    results,
    chart,
    contextSwitches,
    busyTime,
    totalTime
) {

    const gantt = document.getElementById("ganttChart");

    gantt.innerHTML = "";

    const colors = [
        "#0d9488",
        "#2563eb",
        "#7c3aed",
        "#d97706",
        "#dc2626",
        "#0891b2",
        "#4f46e5",
        "#059669"
    ];

    chart.forEach(segment => {

        const block = document.createElement("div");

        block.className = "gantt-block";

        if (segment.pid === "IDLE") {
            block.classList.add("idle");
        } else {
            block.style.background =
                colors[(segment.pid - 1) % colors.length];
        }

        const label = document.createElement("span");
        label.textContent =
            segment.pid === "IDLE" ? "IDLE" : `P${segment.pid}`;

        const timeLabel = document.createElement("small");
        timeLabel.textContent =
            `${segment.start} - ${segment.end}`;

        block.append(label, timeLabel);

        // Segment width proportional to duration
        block.style.flex =
            `${segment.end - segment.start} 0 0`;

        gantt.appendChild(block);
    });


    // Results table
    const table = document.getElementById("resultsTable");

    table.innerHTML = "";

    results.forEach(r => {

        const row = document.createElement("tr");

        [
            `P${r.pid}`,
            r.start,
            r.finish,
            r.waiting,
            r.turnaround,
            r.response
        ].forEach(value => {

            const cell = document.createElement("td");
            cell.textContent = value;
            row.appendChild(cell);
        });

        table.appendChild(row);
    });


    const n = results.length;

    const avgWaiting =
        results.reduce((sum, r) => sum + r.waiting, 0) / n;

    const avgTurnaround =
        results.reduce((sum, r) => sum + r.turnaround, 0) / n;

    const avgResponse =
        results.reduce((sum, r) => sum + r.response, 0) / n;

    const utilization =
        totalTime > 0
        ? (busyTime / totalTime) * 100
        : 0;

    const throughput =
        totalTime > 0
        ? n / totalTime
        : 0;


    document.getElementById("avgWaiting").textContent =
        avgWaiting.toFixed(2);

    document.getElementById("avgTurnaround").textContent =
        avgTurnaround.toFixed(2);

    document.getElementById("avgResponse").textContent =
        avgResponse.toFixed(2);

    document.getElementById("contextSwitches").textContent =
        contextSwitches;

    document.getElementById("cpuUtilization").textContent =
        utilization.toFixed(2) + "%";

    document.getElementById("throughput").textContent =
        throughput.toFixed(3) + " processes/unit time";
}


// Run button
document.getElementById("runScheduler")
    .addEventListener("click", runAFHS);


// Load example
document.getElementById("loadExample")
    .addEventListener("click", function () {

        processes.length = 0;
        nextPID = 1;

        const example = [
            { arrival: 0, burst: 8, priority: 2 },
            { arrival: 1, burst: 4, priority: 5 },
            { arrival: 2, burst: 2, priority: 3 },
            { arrival: 3, burst: 1, priority: 4 }
        ];

        example.forEach(p => {
            processes.push({
                pid: nextPID++,
                ...p
            });
        });

        renderProcesses();
    });


// Reset
document.getElementById("reset")
    .addEventListener("click", function () {

        processes.length = 0;
        nextPID = 1;

        renderProcesses();

        document.getElementById("ganttChart").innerHTML = "";
        document.getElementById("resultsTable").innerHTML = "";

        [
            "avgWaiting",
            "avgTurnaround",
            "avgResponse",
            "contextSwitches",
            "cpuUtilization",
            "throughput"
        ].forEach(id => {
            document.getElementById(id).textContent = "-";
        });
    });
