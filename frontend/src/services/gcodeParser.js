//intérprete de G-code
//Este módulo será responsable de convertir el texto G-code en instrucciones estructuradas que nuestro Job Manager pueda comprender.

const TOKEN_REGEX = /([A-Za-z])\s*([-+]?(?:\d+(?:\.\d*)?|\.\d+))/g;

const ALLOWED_G_CODES = new Set([
    0, 1, 17, 21, 90, 94,
]);

const ALLOWED_M_CODES = new Set([
    2, 3, 5,
]);

function throwLineError(lineNumber, message) {

    throw new Error(
        `Linea ${lineNumber}: ${message}`
    );

}

// ==========================================
// PARSEAR UNA LINEA
// ==========================================

function tokenizeLine(line, lineNumber) {

    const content = line
        .replace(/\([^)]*\)/g, "")
        .split(";")[0]
        .trim();

    if (!content) return [];

    const matches = [...content.matchAll(TOKEN_REGEX)];

    const residue = content
        .replace(TOKEN_REGEX, "")
        .replace(/\s/g, "");

    if (residue.length > 0) {

        throwLineError(
            lineNumber,
            `Sintaxis no reconocida: ${residue}`
        );

    }

    if (matches.length === 0) {

        throwLineError(
            lineNumber,
            "No se encontraron instrucciones."
        );

    }

    return matches.map((match) => ({

        letter: match[1].toUpperCase(),

        value: Number(match[2]),

    }));

}

// ==========================================
// VALIDAR CODIGOS NUMERICOS
// ==========================================

function validateCode(value, allowed, lineNumber, type) {

    if (
        !Number.isInteger(value) ||
        !allowed.has(value)
    ) {

        throwLineError(
            lineNumber,
            `${type}${value} no esta soportado por CNC LAB.`
        );

    }

}

// ==========================================
// PARSER PRINCIPAL
// ==========================================

export function parseGCode(
    gcodeText,
    {
        workWidth,
        workHeight,
        rapidRate = 600,
        maxLines = 50000,
        maxCommands = 20000,
    }
) {

    if (
        typeof gcodeText !== "string" ||
        !gcodeText.trim()
    ) {

        throw new Error(
            "El archivo G-code esta vacio."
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
        !Number.isFinite(rapidRate) ||
        rapidRate <= 0 ||
        rapidRate > 10000
    ) {

        throw new Error(
            "La velocidad rapida no es valida."
        );

    }

    const lines = gcodeText.split(/\r?\n/);

    if (lines.length > maxLines) {

        throw new Error(
            "El archivo supera la cantidad maxima de lineas."
        );

    }

    // ========================================
    // ESTADO MODAL
    // ========================================

    const state = {

        units: null,

        absolute: false,

        plane: null,

        feedMode: null,

        motionMode: null,

        feedRate: null,

        x: 0,

        y: 0,

        penDown: false,

    };

    const setup = {

        units: false,

        absolute: false,

        plane: false,

        feedMode: false,

    };

    const commands = [];

    let ended = false;

    let totalDistance = 0;

    let drawingDistance = 0;

    let rapidDistance = 0;

    let drawingMoves = 0;

    let rapidMoves = 0;

    let penChanges = 0;

    // ========================================
    // RECORRER LINEAS
    // ========================================

    for (let index = 0; index < lines.length; index++) {

        const lineNumber = index + 1;

        const tokens = tokenizeLine(
            lines[index],
            lineNumber
        );

        if (tokens.length === 0) continue;

        if (ended) {

            throwLineError(
                lineNumber,
                "Hay instrucciones despues de M2."
            );

        }

        // ----------------------------------------
        // VALIDAR DIRECCIONES REPETIDAS
        // ----------------------------------------

        const letters = tokens.map(
            (token) => token.letter
        );

        if (
            new Set(letters).size !== letters.length
        ) {

            throwLineError(
                lineNumber,
                "Una instruccion contiene parametros duplicados."
            );

        }

        const words = {};

        tokens.forEach((token) => {

            const letter = token.letter;

            if (!["G", "M", "X", "Y", "F"].includes(letter)) {

                throwLineError(
                    lineNumber,
                    `Parametro ${letter} no soportado.`
                );

            }

            words[letter] = token.value;

        });

        const gCode = words.G;
        const mCode = words.M;

        // ----------------------------------------
        // VALIDAR G-CODES
        // ----------------------------------------

        if (gCode !== undefined) {

            validateCode(
                gCode,
                ALLOWED_G_CODES,
                lineNumber,
                "G"
            );

            switch (gCode) {

                case 21:

                    state.units = "MM";
                    setup.units = true;

                    break;

                case 90:

                    state.absolute = true;
                    setup.absolute = true;

                    break;

                case 17:

                    state.plane = "XY";
                    setup.plane = true;

                    break;

                case 94:

                    state.feedMode = "UNITS_PER_MINUTE";
                    setup.feedMode = true;

                    break;

                case 0:
                case 1:

                    state.motionMode = gCode;

                    break;

            }

        }

        // ----------------------------------------
        // VALIDAR VELOCIDAD
        // ----------------------------------------

        if (words.F !== undefined) {

            if (
                words.F <= 0 ||
                words.F > 5000
            ) {

                throwLineError(
                    lineNumber,
                    "Velocidad F fuera de los limites permitidos."
                );

            }

            state.feedRate = words.F;

        }

        // ----------------------------------------
        // VALIDAR CONFIGURACION DE MOVIMIENTO
        // ----------------------------------------

        if (
            words.X !== undefined ||
            words.Y !== undefined
        ) {

            if (state.units !== "MM") {

                throwLineError(
                    lineNumber,
                    "Debe utilizarse G21 antes de mover la maquina."
                );

            }

            if (!state.absolute) {

                throwLineError(
                    lineNumber,
                    "Solo se soportan coordenadas absolutas G90."
                );

            }

            if (state.plane !== "XY") {

                throwLineError(
                    lineNumber,
                    "Solo se soporta el plano XY."
                );

            }

            if (state.feedMode !== "UNITS_PER_MINUTE") {

                throwLineError(
                    lineNumber,
                    "Debe utilizarse G94 antes de los movimientos."
                );

            }

            if (state.motionMode === null) {

                throwLineError(
                    lineNumber,
                    "No se especifico G0 o G1 para el movimiento."
                );

            }

            const target = {

                x: words.X !== undefined
                    ? words.X
                    : state.x,

                y: words.Y !== undefined
                    ? words.Y
                    : state.y,

            };

            // --------------------------------------
            // VALIDAR LIMITES DEL AREA
            // --------------------------------------

            const tolerance = 0.001;

            if (
                target.x < -tolerance ||
                target.y < -tolerance ||
                target.x > workWidth + tolerance ||
                target.y > workHeight + tolerance
            ) {

                throwLineError(
                    lineNumber,
                    `Destino fuera del area: X${target.x} Y${target.y}.`
                );

            }

            if (
                target.x < 0 ||
                target.y < 0
            ) {

                throwLineError(
                    lineNumber,
                    "Coordenadas negativas no permitidas."
                );

            }

            // --------------------------------------
            // CALCULAR DESPLAZAMIENTO
            // --------------------------------------

            const from = {

                x: state.x,

                y: state.y,

            };

            const distance = Math.hypot(

                target.x - from.x,

                target.y - from.y

            );

            if (distance > 0.0001) {

                const isRapid = state.motionMode === 0;

                // if (!isRapid && state.feedRate === null) {

                //     throwLineError(
                //         lineNumber,
                //         "El movimiento G1 necesita una velocidad F."
                //     );

                // }
                if (isRapid && state.penDown) {

                    throwLineError(
                        lineNumber,
                        "No se permite un movimiento G0 con el lapiz abajo. Utiliza M5 antes de G0."
                    );
                }
                
                const command = {

                    type: "MOVE",

                    mode: isRapid ? "G0" : "G1",

                    lineNumber,

                    from,

                    to: target,

                    distance,

                    feedRate: isRapid
                        ? rapidRate
                        : state.feedRate,

                    draw: (
                        !isRapid &&
                        state.penDown
                    ),

                };

                commands.push(command);

                if (isRapid) {

                    rapidMoves++;

                    rapidDistance += distance;

                } else {

                    drawingMoves++;

                    if (command.draw) {
                        drawingDistance += distance;
                    }

                }

                totalDistance += distance;

            }

            state.x = target.x;
            state.y = target.y;

        }

        // ----------------------------------------
        // VALIDAR M-CODES
        // ----------------------------------------

        if (mCode !== undefined) {

            validateCode(
                mCode,
                ALLOWED_M_CODES,
                lineNumber,
                "M"
            );

            if (
                words.X !== undefined ||
                words.Y !== undefined ||
                words.F !== undefined
            ) {

                throwLineError(
                    lineNumber,
                    "Separar los comandos M de los movimientos."
                );

            }

            if (mCode === 3) {

                if (!state.penDown) {

                    state.penDown = true;

                    commands.push({

                        type: "PEN",

                        down: true,

                        lineNumber,

                    });

                    penChanges++;

                }

            }

            else if (mCode === 5) {

                if (state.penDown) {

                    state.penDown = false;

                    commands.push({

                        type: "PEN",

                        down: false,

                        lineNumber,

                    });

                    penChanges++;

                }

            }

            else if (mCode === 2) {

                if (state.penDown) {

                    throwLineError(
                        lineNumber,
                        "Debe levantarse el lapiz antes de finalizar."
                    );

                }

                ended = true;

                commands.push({

                    type: "END",

                    lineNumber,

                });

            }

        }

        if (commands.length > maxCommands) {

            throwLineError(
                lineNumber,
                "El trabajo supera el limite de instrucciones."
            );

        }

    }

    // ========================================
    // VALIDACIONES FINALES
    // ========================================

    if (!setup.units || state.units !== "MM") {

        throw new Error(
            "El trabajo debe comenzar configurando G21."
        );

    }

    if (!setup.absolute || !state.absolute) {

        throw new Error(
            "El trabajo debe utilizar coordenadas absolutas G90."
        );

    }

    if (!setup.plane || state.plane !== "XY") {

        throw new Error(
            "El trabajo debe utilizar el plano G17."
        );

    }

    if (!setup.feedMode) {

        throw new Error(
            "El trabajo debe configurar G94."
        );

    }

    if (!ended) {

        throw new Error(
            "El trabajo no contiene el comando final M2."
        );

    }

    if (state.penDown) {

        throw new Error(
            "El trabajo finaliza con el lapiz abajo."
        );

    }

    if (commands.length === 0) {

        throw new Error(
            "El trabajo no contiene instrucciones ejecutables."
        );

    }

    // ========================================
    // RESULTADO
    // ========================================

    return {

        commands,

        finalPosition: {

            x: state.x,

            y: state.y,

        },

        statistics: {

            lineCount: lines.length,

            commandCount: commands.length,

            drawingMoves,

            rapidMoves,

            penChanges,

            totalDistance,

            drawingDistance,

            rapidDistance,

        },

    };

}