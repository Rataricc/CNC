
// ==========================================
// CNC LAB - GCODE GENERATOR
// Version 1.0
// ==========================================

// ==========================================
// FORMATEAR COORDENADAS
// ==========================================

function formatCoordinate(value) {

    if (!Number.isFinite(value)) {

        throw new Error(
            "Se detecto una coordenada no valida."
        );

    }

    let rounded = Number(value.toFixed(3));

    // Evitar valores como -0.000.

    if (Math.abs(rounded) < 0.0005) {
        rounded = 0;
    }

    return rounded.toFixed(3);

}

// ==========================================
// VALIDAR PARAMETROS
// ==========================================

function validateParameters({
    paths,
    workWidth,
    workHeight,
    feedRate,
    rapidRate,
}) {

    if (!Array.isArray(paths) || paths.length === 0) {

        throw new Error(
            "No hay trayectorias disponibles."
        );

    }

    if (
        !Number.isFinite(workWidth) ||
        !Number.isFinite(workHeight) ||
        workWidth <= 0 ||
        workHeight <= 0
    ) {

        throw new Error(
            "Las dimensiones del area de trabajo son invalidas."
        );

    }

    if (
        !Number.isFinite(feedRate) ||
        feedRate < 1 ||
        feedRate > 5000
    ) {

        throw new Error(
            "La velocidad de dibujo debe estar entre 1 y 5000 mm/min."
        );

    }

    if (
        !Number.isFinite(rapidRate) ||
        rapidRate < 1 ||
        rapidRate > 10000
    ) {

        throw new Error(
            "La velocidad de desplazamiento debe estar entre 1 y 10000 mm/min."
        );

    }

}

// ==========================================
// NORMALIZAR UNA TRAYECTORIA
// ==========================================

function normalizePath(path, workWidth, workHeight) {

    if (
        !path ||
        !Array.isArray(path.points) ||
        path.points.length < 2
    ) {

        return null;

    }

    let points = [];

    // ----------------------------------------
    // VALIDAR COORDENADAS
    // ----------------------------------------

    path.points.forEach((point) => {

        if (
            !Number.isFinite(point.x) ||
            !Number.isFinite(point.y)
        ) {

            throw new Error(
                "Una trayectoria contiene coordenadas invalidas."
            );

        }

        const tolerance = 0.001;

        if (
            point.x < -tolerance ||
            point.y < -tolerance ||
            point.x > workWidth + tolerance ||
            point.y > workHeight + tolerance
        ) {

            throw new Error(
                "Una trayectoria excede el area de trabajo."
            );

        }

        // Evitamos coordenadas negativas por redondeo.

        points.push({

            x: Math.max(0, point.x),

            y: Math.max(0, point.y),

        });

    });

    // ----------------------------------------
    // ELIMINAR PUNTOS DUPLICADOS CONSECUTIVOS
    // ----------------------------------------

    const filteredPoints = [];

    points.forEach((point) => {

        const previous =
            filteredPoints[filteredPoints.length - 1];

        if (!previous) {

            filteredPoints.push(point);

            return;

        }

        const distance = Math.hypot(
            point.x - previous.x,
            point.y - previous.y
        );

        if (distance > 0.0001) {

            filteredPoints.push(point);

        }

    });

    points = filteredPoints;

    // ----------------------------------------
    // CERRAR GEOMETRIAS CERRADAS
    // ----------------------------------------

    if (path.closed && points.length >= 2) {

        const first = points[0];

        const last = points[points.length - 1];

        const distance = Math.hypot(
            first.x - last.x,
            first.y - last.y
        );

        if (distance > 0.001) {

            points.push({

                x: first.x,
                y: first.y,

            });

        }

    }

    if (points.length < 2) {
        return null;
    }

    return {

        id: path.id,
        type: path.type,
        points,

    };

}

// ==========================================
// CALCULAR DISTANCIA DE UNA TRAYECTORIA
// ==========================================

function calculatePathLength(points) {

    let length = 0;

    for (let i = 1; i < points.length; i++) {

        const previous = points[i - 1];

        const current = points[i];

        length += Math.hypot(
            current.x - previous.x,
            current.y - previous.y
        );

    }

    return length;

}

// ==========================================
// CALCULAR ESTIMACION DE TIEMPO
// ==========================================

function formatDuration(seconds) {

    if (!Number.isFinite(seconds)) {
        return "--";
    }

    const totalSeconds = Math.ceil(seconds);

    const minutes = Math.floor(totalSeconds / 60);

    const remainingSeconds = totalSeconds % 60;

    return (
        `${minutes.toString().padStart(2, "0")}:` +
        `${remainingSeconds.toString().padStart(2, "0")}`
    );

}

// ==========================================
// GENERADOR PRINCIPAL
// ==========================================

export function generateGCode({

    paths,

    workWidth,

    workHeight,

    feedRate = 300,

    rapidRate = 600,

}) {

    // ----------------------------------------
    // VALIDACION
    // ----------------------------------------

    validateParameters({

        paths,

        workWidth,

        workHeight,

        feedRate,

        rapidRate,

    });

    // ----------------------------------------
    // NORMALIZAR TRAYECTORIAS
    // ----------------------------------------

    const validPaths = paths
        .map((path) => normalizePath(
            path,
            workWidth,
            workHeight
        ))
        .filter(Boolean);

    if (validPaths.length === 0) {

        throw new Error(
            "No existen trayectorias validas para generar G-code."
        );

    }

    // ========================================
    // INICIALIZAR ARCHIVO
    // ========================================

    const lines = [];

    lines.push("; ====================================");
    lines.push("; CNC LAB - GENERATED GCODE");
    lines.push("; PROFILE: CNC LAB PLOTTER V1");
    lines.push("; By: CNC LAB - UTN FRRe - Rataric, Villordo, Esperguin");
    lines.push("; ====================================");

    lines.push(`; WORK AREA: ${formatCoordinate(workWidth)} X ${formatCoordinate(workHeight)} MM`);

    lines.push(`; FEED RATE: ${feedRate} MM/MIN`);

    lines.push(`; RAPID RATE: ${rapidRate} MM/MIN`);

    lines.push(`; PATHS: ${validPaths.length}`);

    lines.push("");

    // ========================================
    // CONFIGURACION GENERAL
    // ========================================

    lines.push("G21");
    lines.push("G90");
    lines.push("G17");
    lines.push("G94");

    lines.push("");

    // Siempre comenzamos con el lapiz arriba.

    lines.push("M5");

    lines.push("");

    // ========================================
    // ESTADISTICAS
    // ========================================

    let cuttingLength = 0;

    let travelLength = 0;

    let drawingMoves = 0;

    let rapidMoves = 0;

    let previousEndPoint = null;

    // ========================================
    // PROCESAR TRAYECTORIAS
    // ========================================

    validPaths.forEach((path, pathIndex) => {

        const points = path.points;

        const firstPoint = points[0];

        const lastPoint = points[points.length - 1];

        // ----------------------------------------
        // CALCULAR TRASLADO ENTRE TRAYECTORIAS
        // ----------------------------------------

        if (previousEndPoint) {

            const distance = Math.hypot(

                firstPoint.x - previousEndPoint.x,

                firstPoint.y - previousEndPoint.y

            );

            travelLength += distance;

            rapidMoves++;

            // if (distance > 0.0001) {
            //     rapidMoves++;
            // }

        }

        // ----------------------------------------
        // IDENTIFICADOR DE TRAYECTORIA
        // ----------------------------------------

        lines.push(
            `; PATH ${pathIndex + 1} - ${path.type.toUpperCase()}`
        );

        // ----------------------------------------
        // MOVIMIENTO RAPIDO
        // ----------------------------------------

        lines.push(
            `G0 X${formatCoordinate(firstPoint.x)} Y${formatCoordinate(firstPoint.y)}`
        );

        // ----------------------------------------
        // BAJAR LAPIZ
        // ----------------------------------------

        lines.push("M3");

        // ----------------------------------------
        // MOVIMIENTOS DE DIBUJO
        // ----------------------------------------

        let currentPathLength = 0;
        let pathMoveCount = 0;

        for (let i = 1; i < points.length; i++) {

            const point = points[i];

            const previous = points[i - 1];

            const distance = Math.hypot(
                point.x - previous.x,
                point.y - previous.y
            );

            if (distance <= 0.0001) {
                continue;
            }

            currentPathLength += distance;

            let command = (
                `G1 X${formatCoordinate(point.x)}` +
                ` Y${formatCoordinate(point.y)}`
            );

            // La velocidad queda definida en el primer G1
            // de cada trayectoria.

            // if (drawingMoves === 0 || i === 1) {

            //     command += ` F${formatCoordinate(feedRate)}`;

            // }

            if (pathMoveCount === 0) {
                command += ` F${formatCoordinate(feedRate)}`;
            }

            lines.push(command);

            drawingMoves++;
            pathMoveCount++;

        }

        cuttingLength += currentPathLength;

        // ----------------------------------------
        // LEVANTAR LAPIZ
        // ----------------------------------------

        lines.push("M5");

        lines.push("");

        previousEndPoint = lastPoint;

    });

    // ========================================
    // FINALIZAR TRABAJO
    // ========================================

    lines.push("M5");

    lines.push("M2");

    // ========================================
    // ESTIMACION
    // ========================================

    const cuttingSeconds =
        cuttingLength / (feedRate / 60);

    const travelSeconds =
        travelLength / (rapidRate / 60);

    const estimatedSeconds =
        cuttingSeconds + travelSeconds;

    const gcode = lines.join("\n");

    // ========================================
    // RESULTADO
    // ========================================

    return {

        gcode,

        statistics: {

            pathCount: validPaths.length,

            drawingMoves,

            rapidMoves,

            cuttingLength,

            travelLength,

            estimatedSeconds,

            formattedDuration:
                formatDuration(estimatedSeconds),

            lineCount: lines.length,

            fileSize: new Blob([gcode]).size,

        },

    };

}