import {
    useCallback,
    useEffect,
    useRef,
    useState,
} from "react";

import {
    getStepEvent,
} from "../services/stepPlanner";

// ==========================================
// CONFIGURACION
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
// POSICION CUANTIZADA
// ==========================================

function getQuantizedPosition(
    xSteps,
    ySteps,
    stepPlan
) {

    return {

        x: xSteps / stepPlan.stepsPerMmX,

        y: ySteps / stepPlan.stepsPerMmY,

    };

}

// ==========================================
// PUBLICAR ESTADO
// ==========================================

function createSnapshot(runtime) {

    const total = runtime.commands.length;

    const currentProgress = runtime.activeMove
        ? runtime.activeMove.progress
        : 0;

    const progressPercent = total > 0

        ? Math.min(
            100,
            (
                (runtime.commandIndex + currentProgress) /
                total
            ) * 100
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
    // ACTUALIZAR INTERFAZ
    // ========================================

    const publish = useCallback(() => {

        setJobState(
            createSnapshot(runtimeRef.current)
        );

    }, []);

    // ========================================
    // CARGAR TRABAJO
    // ========================================

    const loadJob = useCallback((parsedJob, sourceGCode) => {

        if (
            !parsedJob ||
            !Array.isArray(parsedJob.commands) ||
            parsedJob.commands.length === 0
        ) {

            throw new Error(
                "No existen instrucciones para preparar."
            );

        }

        // Comprobar que todos los movimientos
        // tengan una planificacion DDA.

        const invalidCommand = parsedJob.commands.find(
            (command) => {

                if (command.type === "MOVE") {

                    const plan = command.plan?.stepPlan;

                    return (
                        !plan ||
                        !Number.isInteger(plan.totalEvents) ||
                        !Number.isFinite(plan.stepsPerMmX) ||
                        !Number.isFinite(plan.stepsPerMmY)
                    );

                }

                return !["PEN", "END"].includes(command.type);

            }
        );

        if (invalidCommand) {

            throw new Error(
                "El trabajo contiene instrucciones sin planificacion DDA valida."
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

        // Conservamos la ultima posicion alcanzada
        // por los eventos DDA ejecutados.

        runtime.activeMove = null;

        runtime.penDown = false;

        runtime.status = "STOPPED";

        publish();

    }, [publish]);

    // ========================================
    // EJECUTAR UNA INSTRUCCION COMPLETA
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

            const stepPlan = command.plan.stepPlan;

            // Posicion inicial cuantizada.

            runtime.position = getQuantizedPosition(
                stepPlan.startXSteps,
                stepPlan.startYSteps,
                stepPlan
            );

            // Ejecutamos todos los eventos DDA
            // de esta instruccion.

            for (
                let i = 0;
                i < stepPlan.totalEvents;
                i++
            ) {

                const event = getStepEvent(
                    stepPlan,
                    i
                );

                const previous = {
                    ...runtime.position,
                };

                const next = getQuantizedPosition(
                    event.positionXSteps,
                    event.positionYSteps,
                    stepPlan
                );

                if (
                    command.draw &&
                    runtime.penDown
                ) {

                    runtime.completedSegments.push({

                        from: previous,

                        to: next,

                    });

                }

                runtime.position = next;

            }

            // Asegurar posicion final cuantizada.

            runtime.position = getQuantizedPosition(
                stepPlan.targetXSteps,
                stepPlan.targetYSteps,
                stepPlan
            );

        }

        // ----------------------------------------
        // CONTROL DEL LAPIZ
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
    // PROCESAMIENTO DDA
    // ========================================

    const tick = useCallback(() => {

        const runtime = runtimeRef.current;

        if (runtime.status !== "RUNNING") {
            return;
        }

        let operations = 0;

        // Limite de instrucciones instantaneas
        // procesadas en un mismo ciclo.

        while (
            runtime.status === "RUNNING" &&
            operations < 100
        ) {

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

                    operations++;

                    continue;

                }

                // ------------------------------------
                // FINALIZAR
                // ------------------------------------

                if (command.type === "END") {

                    runtime.penDown = false;

                    runtime.commandIndex++;

                    runtime.status = "COMPLETED";

                    break;

                }

                // ------------------------------------
                // MOVIMIENTO
                // ------------------------------------

                if (command.type === "MOVE") {

                    const stepPlan = command.plan.stepPlan;

                    runtime.position = getQuantizedPosition(

                        stepPlan.startXSteps,

                        stepPlan.startYSteps,

                        stepPlan

                    );

                    // ----------------------------------
                    // MOVIMIENTO SIN EVENTOS
                    // ----------------------------------

                    if (stepPlan.totalEvents === 0) {

                        runtime.position = getQuantizedPosition(

                            stepPlan.targetXSteps,

                            stepPlan.targetYSteps,

                            stepPlan

                        );

                        runtime.commandIndex++;

                        operations++;

                        continue;

                    }

                    // ----------------------------------
                    // INICIAR MOVIMIENTO DDA
                    // ----------------------------------

                    const durationMs = Math.max(

                        1,

                        stepPlan.durationSeconds * 1000

                    );

                    runtime.activeMove = {

                        ...command,

                        stepPlan,

                        elapsedMs: 0,

                        durationMs,

                        nextEventIndex: 0,

                        progress: 0,

                    };

                }

            }

            // --------------------------------------
            // ACTUALIZAR EVENTOS DEL MOVIMIENTO
            // --------------------------------------

            const movement = runtime.activeMove;

            if (!movement) {
                break;
            }

            const stepPlan = movement.stepPlan;

            const totalEvents = stepPlan.totalEvents;

            const eventIntervalMs = (
                movement.durationMs / totalEvents
            );

            // Tiempo transcurrido de simulacion.

            movement.elapsedMs += (
                TICK_MS * simulationSpeed
            );

            // Cantidad de eventos que ya deberian
            // haberse ejecutado.

            const dueEvents = Math.min(

                totalEvents,

                Math.floor(
                    movement.elapsedMs / eventIntervalMs
                )

            );

            // --------------------------------------
            // EJECUTAR EVENTOS DDA PENDIENTES
            // --------------------------------------

            while (
                movement.nextEventIndex < dueEvents
            ) {

                const event = getStepEvent(

                    stepPlan,

                    movement.nextEventIndex

                );

                const previous = {
                    ...runtime.position,
                };

                const next = getQuantizedPosition(

                    event.positionXSteps,

                    event.positionYSteps,

                    stepPlan

                );

                // Registrar cada pequeño desplazamiento
                // del lápiz cuando esta dibujando.

                if (
                    movement.draw &&
                    runtime.penDown
                ) {

                    runtime.completedSegments.push({

                        from: previous,

                        to: next,

                    });

                }

                runtime.position = next;

                movement.nextEventIndex++;

            }

            // --------------------------------------
            // ACTUALIZAR PROGRESO
            // --------------------------------------

            movement.progress = (

                movement.nextEventIndex / totalEvents

            );

            // --------------------------------------
            // MOVIMIENTO TERMINADO
            // --------------------------------------

            if (
                movement.nextEventIndex >= totalEvents
            ) {

                runtime.position = getQuantizedPosition(

                    stepPlan.targetXSteps,

                    stepPlan.targetYSteps,

                    stepPlan

                );

                runtime.commandIndex++;

                runtime.activeMove = null;

                operations++;

                // Continuamos con la siguiente instruccion.

                continue;

            }

            // Todavia hay eventos DDA pendientes.

            break;

        }

        // Publicamos el estado actualizado.

        publish();

    }, [
        publish,
        simulationSpeed,
    ]);

    // ========================================
    // INTERVALO DE SIMULACION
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

    }, [
        jobState.status,
        tick,
    ]);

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