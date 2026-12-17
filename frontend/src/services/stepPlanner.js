/*
    Este archivo se encargará de convertir cada desplazamiento expresado en milímetros 
    en una secuencia de eventos de pasos X/Y.
*/

const EPSILON = 0.000001;

// ==========================================
// CREAR PLAN DISCRETO DE UN MOVIMIENTO
// ==========================================

export function createStepPlan(
    command,
    {
        stepsPerMmX,
        stepsPerMmY,
    }
) {

    // ----------------------------------------
    // VALIDAR CALIBRACIONES
    // ----------------------------------------

    if (
        !Number.isFinite(stepsPerMmX) ||
        !Number.isFinite(stepsPerMmY) ||
        stepsPerMmX <= 0 ||
        stepsPerMmY <= 0
    ) {

        throw new Error(
            "La resolucion de pasos por milimetro no es valida."
        );

    }

    if (
        !command ||
        !command.from ||
        !command.to
    ) {

        throw new Error(
            "El movimiento no contiene posiciones validas."
        );

    }

    // ----------------------------------------
    // CONVERTIR POSICIONES ABSOLUTAS A PASOS
    // ----------------------------------------

    const startXSteps = Math.round(
        command.from.x * stepsPerMmX
    );

    const startYSteps = Math.round(
        command.from.y * stepsPerMmY
    );

    const targetXSteps = Math.round(
        command.to.x * stepsPerMmX
    );

    const targetYSteps = Math.round(
        command.to.y * stepsPerMmY
    );

    // ----------------------------------------
    // CALCULAR DIFERENCIA DE PASOS
    // ----------------------------------------

    const deltaXSteps =
        targetXSteps - startXSteps;

    const deltaYSteps =
        targetYSteps - startYSteps;

    const absX = Math.abs(deltaXSteps);

    const absY = Math.abs(deltaYSteps);

    // El eje con mayor cantidad de pasos
    // determina la cantidad total de eventos.

    const totalEvents = Math.max(
        absX,
        absY
    );

    // ----------------------------------------
    // DIRECCIONES
    // ----------------------------------------

    const directionX = Math.sign(deltaXSteps);

    const directionY = Math.sign(deltaYSteps);

    // ----------------------------------------
    // DURACION DEL MOVIMIENTO
    // ----------------------------------------

    const durationSeconds =
        command.plan?.durationSeconds ??
        (
            Number.isFinite(command.distance) &&
                Number.isFinite(command.feedRate) &&
                command.feedRate > 0
                ? command.distance / command.feedRate * 60
                : 0
        );

    if (
        !Number.isFinite(durationSeconds) ||
        durationSeconds < 0
    ) {

        throw new Error(
            "La duracion del movimiento no es valida."
        );

    }

    const eventIntervalSeconds = totalEvents > 0

        ? durationSeconds / totalEvents

        : 0;

    // ----------------------------------------
    // RESULTADO
    // ----------------------------------------

    return {

        startXSteps,
        startYSteps,

        targetXSteps,
        targetYSteps,

        deltaXSteps,
        deltaYSteps,

        absX,
        absY,

        directionX,
        directionY,

        totalEvents,

        durationSeconds,

        eventIntervalSeconds,

        stepsPerMmX,
        stepsPerMmY,

        belowVirtualResolution: (
            totalEvents === 0
        ),

        calibrated: false,

    };

}

// ==========================================
// OBTENER UN EVENTO DDA
// ==========================================

export function getStepEvent(stepPlan, eventIndex) {

    if (
        !stepPlan ||
        !Number.isInteger(eventIndex) ||
        eventIndex < 0 ||
        eventIndex >= stepPlan.totalEvents
    ) {

        throw new Error(
            "El indice del evento esta fuera de rango."
        );

    }

    const total = stepPlan.totalEvents;

    // ----------------------------------------
    // PASOS ACUMULADOS ANTES DEL EVENTO
    // ----------------------------------------

    const previousX = Math.floor(
        eventIndex * stepPlan.absX / total
    );

    const previousY = Math.floor(
        eventIndex * stepPlan.absY / total
    );

    // ----------------------------------------
    // PASOS ACUMULADOS DESPUES DEL EVENTO
    // ----------------------------------------

    const currentX = Math.floor(
        (eventIndex + 1) * stepPlan.absX / total
    );

    const currentY = Math.floor(
        (eventIndex + 1) * stepPlan.absY / total
    );

    // ----------------------------------------
    // PASOS QUE DEBE DAR CADA EJE
    // ----------------------------------------

    const stepX = (
        currentX - previousX
    ) * stepPlan.directionX;

    const stepY = (
        currentY - previousY
    ) * stepPlan.directionY;

    // ----------------------------------------
    // POSICION LOGICA ACUMULADA
    // ----------------------------------------

    const positionXSteps = (
        stepPlan.startXSteps +
        currentX * stepPlan.directionX
    );

    const positionYSteps = (
        stepPlan.startYSteps +
        currentY * stepPlan.directionY
    );

    return {

        eventIndex,

        stepX,

        stepY,

        positionXSteps,

        positionYSteps,

        intervalSeconds:
            stepPlan.eventIntervalSeconds,

    };

}