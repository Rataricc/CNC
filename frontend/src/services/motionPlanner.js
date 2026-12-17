//servicio Motion Planner
//Este módulo recibirá el resultado del G-code Parser y agregará información de coordinación a cada movimiento.
/*
    Calcula: 
        - Velocidad de cada eje- Distancia entre dos puntos.
        - Velocidad que corresponde a X.
        - Velocidad que corresponde a Y.
        - Tiempo teórico del movimiento.
*/

import { createStepPlan } from "./stepPlanner";

const EPSILON = 0.000001;
const MAX_TOTAL_STEP_EVENTS = 20000;

// ==========================================
// VALIDAR POSICION
// ==========================================

function validatePosition(position, workWidth, workHeight) {

    if (
        !Number.isFinite(position.x) ||
        !Number.isFinite(position.y)
    ) {

        throw new Error(
            "El movimiento contiene coordenadas invalidas."
        );

    }

    if (
        position.x < -EPSILON ||
        position.y < -EPSILON ||
        position.x > workWidth + EPSILON ||
        position.y > workHeight + EPSILON
    ) {

        throw new Error(
            `Movimiento fuera del area: X${position.x} Y${position.y}`
        );

    }

}

// ==========================================
// CREAR PLAN DE UN MOVIMIENTO LINEAL
// ==========================================

function planLinearMove(command) {

    const dx = command.to.x - command.from.x;

    const dy = command.to.y - command.from.y;

    const distance = Math.hypot(dx, dy);

    if (distance <= EPSILON) {

        throw new Error(
            "Se encontro un movimiento sin desplazamiento."
        );

    }

    const feedRate = command.feedRate;

    if (
        !Number.isFinite(feedRate) ||
        feedRate <= 0
    ) {

        throw new Error(
            "La velocidad del movimiento no es valida."
        );

    }

    // ----------------------------------------
    // DISTRIBUCION DE VELOCIDAD
    // ----------------------------------------

    const ratioX = Math.abs(dx) / distance;

    const ratioY = Math.abs(dy) / distance;

    const axisSpeedX = feedRate * ratioX;

    const axisSpeedY = feedRate * ratioY;

    // ----------------------------------------
    // DIRECCION DE LOS EJES
    // ----------------------------------------

    const directionX = Math.sign(dx);

    const directionY = Math.sign(dy);

    // ----------------------------------------
    // TIEMPO DE EJECUCION
    // ----------------------------------------

    const durationSeconds = (
        distance / feedRate
    ) * 60;

    // ----------------------------------------
    // RESULTADO
    // ----------------------------------------

    return {

        distance,

        feedRate,

        durationSeconds,

        axisSpeedX,

        axisSpeedY,

        directionX,

        directionY,

        ratioX,

        ratioY,

        draw: command.draw,

        mode: command.mode,

    };

}

// ==========================================
// CREAR PLAN COMPLETO
// ==========================================

// export function planMotion(
//     parsedJob,
//     {
//         workWidth,
//         workHeight,
//         maxFeedRate = 5000,
//         maxRapidRate = 10000,
//     }
// )

export function planMotion(
    parsedJob,
    {
        workWidth,
        workHeight,

        maxFeedRate = 5000,
        maxRapidRate = 10000,

        // Resolucion EXCLUSIVAMENTE VIRTUAL.
        virtualStepsPerMmX = 10,
        virtualStepsPerMmY = 10,
    }
) {

    // ========================================
    // VALIDACIONES GENERALES
    // ========================================

    if (
        !parsedJob ||
        !Array.isArray(parsedJob.commands) ||
        parsedJob.commands.length === 0
    ) {

        throw new Error(
            "No existen instrucciones para planificar."
        );

    }

    if (
        !Number.isFinite(workWidth) ||
        !Number.isFinite(workHeight) ||
        workWidth <= 0 ||
        workHeight <= 0
    ) {

        throw new Error(
            "El area de trabajo no es valida."
        );

    }

    // ========================================
    //      Validar la resolución virtual
    // ========================================

    if (
        !Number.isFinite(virtualStepsPerMmX) ||
        !Number.isFinite(virtualStepsPerMmY) ||
        virtualStepsPerMmX <= 0 ||
        virtualStepsPerMmY <= 0
    ) {

        throw new Error(
            "La resolucion virtual de los motores no es valida."
        );

    }

    // ========================================
    // ESTADISTICAS
    // ========================================
    let totalXSteps = 0;

    let totalYSteps = 0;

    let totalStepEvents = 0;

    let totalDurationSeconds = 0;

    let drawingDurationSeconds = 0;

    let rapidDurationSeconds = 0;

    let maxAxisSpeedX = 0;

    let maxAxisSpeedY = 0;

    let movementCount = 0;

    const plannedCommands = [];

    // ========================================
    // VALIDAR Y PLANIFICAR
    // ========================================

    parsedJob.commands.forEach((command, index) => {

        if (command.type !== "MOVE") {

            plannedCommands.push({
                ...command,
            });

            return;

        }

        // --------------------------------------
        // VALIDAR POSICIONES
        // --------------------------------------

        validatePosition(
            command.from,
            workWidth,
            workHeight
        );

        validatePosition(
            command.to,
            workWidth,
            workHeight
        );

        // --------------------------------------
        // VALIDAR MODO G0 / G1
        // --------------------------------------

        if (
            command.mode !== "G0" &&
            command.mode !== "G1"
        ) {

            throw new Error(
                `Movimiento ${index + 1}: modo no soportado.`
            );

        }

        // --------------------------------------
        // CREAR PLAN LINEAL
        // --------------------------------------

        const plan = planLinearMove(command);

        const stepPlan = createStepPlan(

            {
                ...command,
                plan,
            },

            {
                stepsPerMmX: virtualStepsPerMmX,
                stepsPerMmY: virtualStepsPerMmY,
            }

        );

        totalXSteps += stepPlan.absX;

        totalYSteps += stepPlan.absY;

        totalStepEvents += stepPlan.totalEvents;
        
        if (totalStepEvents > MAX_TOTAL_STEP_EVENTS) {

            throw new Error(
                "El trabajo supera los 20.000 eventos permitidos para la simulacion."
            );

        }

        const maximumSpeed = command.mode === "G0"
            ? maxRapidRate
            : maxFeedRate;

        if (command.feedRate > maximumSpeed) {

            throw new Error(
                `Movimiento ${index + 1}: velocidad superior al limite configurado.`
            );

        }

        // --------------------------------------
        // ACUMULAR ESTADISTICAS
        // --------------------------------------

        totalDurationSeconds += plan.durationSeconds;

        maxAxisSpeedX = Math.max(
            maxAxisSpeedX,
            plan.axisSpeedX
        );

        maxAxisSpeedY = Math.max(
            maxAxisSpeedY,
            plan.axisSpeedY
        );

        if (command.mode === "G0") {

            rapidDurationSeconds += plan.durationSeconds;

        } else if (command.draw) {

            drawingDurationSeconds += plan.durationSeconds;

        }

        movementCount++;

        // --------------------------------------
        // AGREGAR COMANDO PLANIFICADO
        // --------------------------------------

        // plannedCommands.push({
        //     ...command,
        //     plan: {
        //         ...plan,
        //         index,
        //     },
        // });

        plannedCommands.push({
            ...command,
            plan: {
                ...plan,
                stepPlan,
                index,
            },

        });

    });

    // ========================================
    // RESULTADO DEL PLANIFICADOR
    // ========================================

    return {
        ...parsedJob,
        commands: plannedCommands,
        // planning: {
        //     type: "COORDINATED_LINEAR_XY",
        //     coordinateSystem: "CARTESIAN_MM",
        //     calibrated: false,
        //     physicalExecutionEnabled: false,
        // },

        planning: {
            type: "COORDINATED_LINEAR_XY",
            stepAlgorithm: "DDA",
            coordinateSystem: "CARTESIAN_MM",
            resolution: "VIRTUAL",
            stepsPerMm: {
                x: virtualStepsPerMmX,
                y: virtualStepsPerMmY,
            },
            calibrated: false,
            physicalExecutionEnabled: false,
        },
        statistics: {
            ...parsedJob.statistics,
            movementCount,
            estimatedDurationSeconds:
                totalDurationSeconds,
            drawingDurationSeconds,
            rapidDurationSeconds,
            maxAxisSpeedX,
            maxAxisSpeedY,

            totalXSteps,
            totalYSteps,
            totalStepEvents,
        },
    };
}