//hook de ejecución
//Este hook tendrá toda la lógica de ejecución simulada. No vamos a mezclar temporizadores ni estados de ejecución con los componentes visuales.

import {
    useCallback,
    useEffect,
    useRef,
    useState,
} from "react";

// ==========================================
// CONFIGURACION DEL SIMULADOR
// ==========================================

const TICK_MS = 40;

// ==========================================
// ESTADO INICIAL
// ==========================================

function createInitialRuntime() {

    return {

        status: "IDLE",

        commands: [],

        statistics: null,

        sourceGCode: "",

        commandIndex: 0,

        position: {
            x: 0,
            y: 0,
        },

        penDown: false,

        completedSegments: [],

        activeMove: null,

        progressPercent: 0,

    };

}

// ==========================================
// PUBLICAR ESTADO PARA REACT
// ==========================================

function createSnapshot(runtime) {

    const total = runtime.commands.length;

    const currentProgress = runtime.activeMove
        ? runtime.activeMove.progress
        : 0;

    const progressPercent = total > 0

        ? Math.min(
            100,
            ((runtime.commandIndex + currentProgress) / total) * 100
        )

        : 0;

    return {

        ...runtime,

        position: {
            ...runtime.position,
        },

        activeMove: runtime.activeMove
            ? { ...runtime.activeMove }
            : null,

        progressPercent,

    };

}

// ==========================================
// HOOK PRINCIPAL
// ==========================================

export function useJobManager() {

    const runtimeRef = useRef(
        createInitialRuntime()
    );

    const [jobState, setJobState] = useState(
        () => createSnapshot(runtimeRef.current)
    );

    const [simulationSpeed, setSimulationSpeed] = useState(5);

    // ========================================
    // PUBLICAR CAMBIOS
    // ========================================

    const publish = useCallback(() => {

        setJobState(
            createSnapshot(runtimeRef.current)
        );

    }, []);

    // ========================================
    // CARGAR TRABAJO VALIDADO
    // ========================================

    const loadJob = useCallback((parsedJob, sourceGCode) => {

        if (
            !parsedJob ||
            !Array.isArray(parsedJob.commands) ||
            parsedJob.commands.length === 0
        ) {

            throw new Error(
                "No hay instrucciones validas para preparar."
            );

        }

        const runtime = createInitialRuntime();

        runtime.status = "READY";

        runtime.commands = parsedJob.commands;

        runtime.statistics = parsedJob.statistics;

        runtime.sourceGCode = sourceGCode;

        runtimeRef.current = runtime;

        publish();

    }, [publish]);

    // ========================================
    // INICIAR / REANUDAR
    // ========================================

    const start = useCallback(() => {

        const runtime = runtimeRef.current;

        if (
            runtime.status !== "READY" &&
            runtime.status !== "PAUSED"
        ) {
            return;
        }

        runtime.status = "RUNNING";

        publish();

    }, [publish]);

    // ========================================
    // PAUSAR
    // ========================================

    const pause = useCallback(() => {

        const runtime = runtimeRef.current;

        if (runtime.status !== "RUNNING") {
            return;
        }

        runtime.status = "PAUSED";

        publish();

    }, [publish]);

    // ========================================
    // DETENER
    // ========================================

    const stop = useCallback(() => {

        const runtime = runtimeRef.current;

        if (
            runtime.status !== "RUNNING" &&
            runtime.status !== "PAUSED"
        ) {
            return;
        }

        // Conservamos el tramo recorrido hasta el momento
        // si el lápiz estaba dibujando.

        if (
            runtime.activeMove &&
            runtime.activeMove.draw
        ) {

            const from = runtime.activeMove.from;

            const to = runtime.position;

            const distance = Math.hypot(
                to.x - from.x,
                to.y - from.y
            );

            if (distance > 0.001) {

                runtime.completedSegments = [
                    ...runtime.completedSegments,
                    { from, to },
                ];

            }

        }

        runtime.activeMove = null;

        runtime.penDown = false;

        runtime.status = "STOPPED";

        publish();

    }, [publish]);

    // ========================================
    // EJECUTAR UNA SOLA INSTRUCCION
    // ========================================

    const step = useCallback(() => {

        const runtime = runtimeRef.current;

        if (
            runtime.status !== "READY" &&
            runtime.status !== "PAUSED"
        ) {
            return;
        }

        const command =
            runtime.commands[runtime.commandIndex];

        if (!command) {

            runtime.status = "COMPLETED";

            publish();

            return;

        }

        // ----------------------------------------
        // MOVIMIENTO
        // ----------------------------------------

        if (command.type === "MOVE") {

            if (command.draw) {

                runtime.completedSegments = [
                    ...runtime.completedSegments,
                    {
                        from: command.from,
                        to: command.to,
                    },
                ];

            }

            runtime.position = {
                ...command.to,
            };

            runtime.activeMove = null;

        }

        // ----------------------------------------
        // SERVO
        // ----------------------------------------

        else if (command.type === "PEN") {

            runtime.penDown = command.down;

        }

        // ----------------------------------------
        // FINALIZACION
        // ----------------------------------------

        else if (command.type === "END") {

            runtime.penDown = false;

            runtime.status = "COMPLETED";

        }

        runtime.commandIndex++;

        if (
            runtime.commandIndex >= runtime.commands.length &&
            runtime.status !== "COMPLETED"
        ) {

            runtime.status = "COMPLETED";

        }

        publish();

    }, [publish]);

    // ========================================
    // REINICIAR TRABAJO
    // ========================================

    const reset = useCallback(() => {

        const runtime = runtimeRef.current;

        if (runtime.commands.length === 0) {
            return;
        }

        const sourceGCode = runtime.sourceGCode;

        const commands = runtime.commands;

        const statistics = runtime.statistics;

        runtimeRef.current = {

            ...createInitialRuntime(),

            status: "READY",

            sourceGCode,

            commands,

            statistics,

        };

        publish();

    }, [publish]);

    // ========================================
    // PROCESAMIENTO DE MOVIMIENTOS
    // ========================================

    const tick = useCallback(() => {

        const runtime = runtimeRef.current;

        if (runtime.status !== "RUNNING") {
            return;
        }

        let operations = 0;

        // Procesamos instrucciones instantaneas
        // y movimientos sin bloquear el navegador.

        while (
            operations < 100 &&
            runtime.status === "RUNNING"
        ) {

            operations++;

            // --------------------------------------
            // OBTENER PROXIMA INSTRUCCION
            // --------------------------------------

            if (!runtime.activeMove) {

                const command =
                    runtime.commands[runtime.commandIndex];

                if (!command) {

                    runtime.penDown = false;

                    runtime.status = "COMPLETED";

                    break;

                }

                // ------------------------------------
                // PEN UP / PEN DOWN
                // ------------------------------------

                if (command.type === "PEN") {

                    runtime.penDown = command.down;

                    runtime.commandIndex++;

                    continue;

                }

                // ------------------------------------
                // FIN DEL TRABAJO
                // ------------------------------------

                if (command.type === "END") {

                    runtime.penDown = false;

                    runtime.commandIndex++;

                    runtime.status = "COMPLETED";

                    break;

                }

                // ------------------------------------
                // INICIAR MOVIMIENTO
                // ------------------------------------

                if (command.type === "MOVE") {

                    const feedRate = command.feedRate;

                    // const durationMs = Math.max(
                    //     120,
                    //     (command.distance / feedRate) * 60000
                    // );
                    const plannedDuration = command.plan?.durationSeconds;

                    const durationMs = Math.max(

                        120,

                        Number.isFinite(plannedDuration)

                            ? plannedDuration * 1000

                            : (command.distance / feedRate) * 60000

                    );

                    runtime.activeMove = {

                        ...command,

                        elapsedMs: 0,

                        durationMs,

                        progress: 0,

                    };

                }

            }

            // --------------------------------------
            // ACTUALIZAR MOVIMIENTO
            // --------------------------------------

            const movement = runtime.activeMove;

            if (!movement) {
                break;
            }

            movement.elapsedMs += (
                TICK_MS * simulationSpeed
            );

            movement.progress = Math.min(
                1,
                movement.elapsedMs / movement.durationMs
            );

            const progress = movement.progress;

            runtime.position = {

                x:
                    movement.from.x +
                    (movement.to.x - movement.from.x) * progress,

                y:
                    movement.from.y +
                    (movement.to.y - movement.from.y) * progress,

            };

            // --------------------------------------
            // MOVIMIENTO FINALIZADO
            // --------------------------------------

            if (progress >= 1) {

                runtime.position = {
                    ...movement.to,
                };

                if (movement.draw) {

                    runtime.completedSegments = [
                        ...runtime.completedSegments,
                        {
                            from: movement.from,
                            to: movement.to,
                        },
                    ];

                }

                runtime.commandIndex++;

                runtime.activeMove = null;

                // Pasamos a la siguiente instruccion.

                continue;

            }

            // Todavia esta realizando el movimiento.

            break;

        }

        publish();

    }, [publish, simulationSpeed]);

    // ========================================
    // CICLO DEL SIMULADOR
    // ========================================

    useEffect(() => {

        if (jobState.status !== "RUNNING") {
            return;
        }

        const timer = window.setInterval(
            tick,
            TICK_MS
        );

        return () => {
            window.clearInterval(timer);
        };

    }, [jobState.status, tick]);

    // ========================================
    // RESULTADO
    // ========================================

    return {

        jobState,

        simulationSpeed,

        setSimulationSpeed,

        loadJob,

        start,

        pause,

        stop,

        step,

        reset,

    };

}