/*
    consola de operación: 
        - Estado del trabajo.
        - Porcentaje de avance.
        - Posición virtual X/Y.
        - Estado del lápiz.
        - Cantidad de instrucciones.
        - Botones de ejecución, pausa, reanudación y detención.
        - Velocidad de simulación.
        - Ejecución de una instrucción individual.
*/

import {
    Play,
    Pause,
    Square,
    RotateCcw,
    StepForward,
    Activity,
    Gauge,
    PenTool,
    MapPin,
    CheckCircle2,
    AlertCircle,
    RefreshCw,
    FileCode,
    Route,
} from "lucide-react";

// ==========================================
// ESTADOS VISUALES
// ==========================================

const STATUS_INFO = {

    IDLE: {
        label: "SIN TRABAJO",
        color: "idle",
    },

    READY: {
        label: "LISTO PARA SIMULAR",
        color: "ready",
    },

    RUNNING: {
        label: "SIMULANDO",
        color: "running",
    },

    PAUSED: {
        label: "PAUSADO",
        color: "paused",
    },

    STOPPED: {
        label: "DETENIDO",
        color: "stopped",
    },

    COMPLETED: {
        label: "COMPLETADO",
        color: "completed",
    },

    STALE: {
        label: "G-CODE DESACTUALIZADO",
        color: "stopped",
    },

};

// ==========================================
// COMPONENTE
// ==========================================

export default function JobConsole({

    jobState,

    isPrepared,

    canPrepare,

    prepareError,

    onPrepare,

    onStart,

    onPause,

    onResume,

    onStep,

    onStop,

    onReset,

    simulationSpeed,

    onSimulationSpeedChange,

}) {

    const hasJob = Boolean(
        jobState.commands.length > 0
    );

    const status = hasJob
        ? (isPrepared ? jobState.status : "STALE")
        : "IDLE";
    // const status = isPrepared
    //     ? jobState.status
    //     : "IDLE";

    const info =
        STATUS_INFO[status] || STATUS_INFO.IDLE;

    // const hasJob = Boolean(
    //     isPrepared &&
    //     jobState.commands.length > 0
    // );

    // const status = hasJob
    //     ? (isPrepared ? jobState.status : "STALE")
    //     : "IDLE";

    const isRunning = status === "RUNNING";
    const isPaused = status === "PAUSED";
    const isReady = status === "READY";

    //const canStep = isReady || isPaused;
    const canStep = (
        isReady ||
        (isPaused && !jobState.activeMove)
    );

    const currentCommand =
        hasJob
            ? jobState.commands[jobState.commandIndex]
            : null;

    const currentLine = (
        jobState.activeMove?.lineNumber ??
        currentCommand?.lineNumber ??
        "--"
    );

    return (

        <section className="automation-panel job-console">

            {/* HEADER */}

            <div className="automation-section-heading">

                <div>

                    <span className="eyebrow">
                        07 / GESTION DE TRABAJOS
                    </span>

                    <h2>Job Manager</h2>

                </div>

                <Activity size={21} />

            </div>

            <p className="job-description">
                Validá el G-code y ejecutá una simulación controlada
                de las instrucciones de nuestra CNC.
            </p>

            {/* MODO SIMULACION */}

            <div className="job-simulation-notice">

                <AlertCircle size={17} />

                <div>
                    <strong>SIMULADOR VIRTUAL</strong>

                    <span>
                        Estos movimientos son representaciones gráficas.
                        No se envían órdenes a los motores.
                    </span>
                </div>

            </div>

            {/* VALIDACION */}

            <div className="job-prepare-area">

                <div className="job-prepare-info">

                    <FileCode size={19} />

                    <div>
                        <strong>Preparación del trabajo</strong>

                        <span>
                            {hasJob
                                ? "G-code validado y cargado."
                                : "Validar las instrucciones antes de simular."}
                        </span>
                    </div>

                </div>

                <button
                    type="button"
                    className="job-prepare-button"
                    onClick={onPrepare}
                    disabled={!canPrepare || isRunning || isPaused}
                >

                    <RefreshCw size={16} />

                    Validar y preparar

                </button>

            </div>

            {!isPrepared && jobState.sourceGCode && (

                <div className="job-stale-warning">
                    El G-code cambió. Debés validar y preparar nuevamente
                    el trabajo.
                </div>

            )}

            {prepareError && (

                <div className="automation-error">

                    <AlertCircle size={17} />

                    {prepareError}

                </div>

            )}

            {/* ESTADO */}

            <div className="job-status-section">

                <div className="job-status-heading">

                    <span>ESTADO DEL TRABAJO</span>

                    <div className={`job-status-badge ${info.color}`}>
                        <span></span>
                        {info.label}
                    </div>

                </div>

                <div className="job-progress-track">

                    <div
                        className="job-progress-value"
                        style={{
                            width: `${isPrepared ? jobState.progressPercent : 0}%`,
                        }}
                    />

                </div>

                <div className="job-progress-labels">

                    <span>
                        {isPrepared
                            ? `${jobState.progressPercent.toFixed(1)}% completado`
                            : "0% completado"}
                    </span>

                    <span>
                        {isPrepared
                            ? `${jobState.commandIndex} / ${jobState.commands.length} instrucciones`
                            : "Sin instrucciones"}
                    </span>

                </div>

            </div>

            {/* INFORMACION DE MAQUINA */}

            <div className="job-machine-info">

                <div className="job-data-card">

                    <div>
                        <MapPin size={16} />
                        POSICION X
                    </div>

                    <strong>
                        {isPrepared
                            ? jobState.position.x.toFixed(2)
                            : "0.00"}
                    </strong>

                    <span>mm virtuales</span>

                </div>

                <div className="job-data-card">

                    <div>
                        <MapPin size={16} />
                        POSICION Y
                    </div>

                    <strong>
                        {isPrepared
                            ? jobState.position.y.toFixed(2)
                            : "0.00"}
                    </strong>

                    <span>mm virtuales</span>

                </div>

                <div className="job-data-card">

                    <div>
                        <PenTool size={16} />
                        LAPIZ
                    </div>

                    <strong className={
                        isPrepared && jobState.penDown
                            ? "pen-active"
                            : "pen-inactive"
                    }>
                        {isPrepared && jobState.penDown ? "DOWN" : "UP"}
                    </strong>

                    <span>Estado lógico</span>

                </div>

            </div>

            {/* DETALLE DE EJECUCION */}

            <div className="job-details">

                <div>
                    <span>Instrucción actual</span>

                    <strong>{jobState.commandIndex + (isPrepared ? 1 : 0)}</strong>
                </div>

                <div>
                    <span>Línea G-code</span>

                    <strong>{isPrepared ? currentLine : "--"}</strong>
                </div>

                <div>
                    <span>Movimientos de dibujo</span>

                    <strong>
                        {hasJob
                            ? jobState.statistics?.drawingMoves ?? 0
                            : 0}
                    </strong>
                </div>
            </div>


            {/* ==========================================
                        MOTION PLANNER INFORMATION
                ========================================== */}

            {hasJob && jobState.statistics && (

                <div className="motion-planner-panel">

                    <div className="motion-planner-heading">

                        <Activity size={17} />

                        <strong>COORDINACION DE MOVIMIENTOS</strong>

                    </div>

                    <div className="motion-planner-grid">

                        <div>
                            <span>Velocidad máxima X</span>

                            <strong>
                                {jobState.statistics.maxAxisSpeedX?.toFixed(2) ?? "--"}
                            </strong>

                            <small>mm/min</small>
                        </div>

                        <div>
                            <span>Velocidad máxima Y</span>

                            <strong>
                                {jobState.statistics.maxAxisSpeedY?.toFixed(2) ?? "--"}
                            </strong>

                            <small>mm/min</small>
                        </div>

                        <div>
                            <span>Tiempo teórico</span>

                            <strong>
                                {jobState.statistics.estimatedDurationSeconds?.toFixed(2) ?? "--"}
                            </strong>

                            <small>segundos</small>
                        </div>

                        <div>
                            <span>Movimientos</span>

                            <strong>
                                {jobState.statistics.movementCount ?? "--"}
                            </strong>

                            <small>segmentos XY</small>
                        </div>

                    </div>


                    {/* ==========================================
    DISCRETE STEP PLANNING
========================================== */}

                    <div className="step-planner-summary">

                        <div className="step-planner-title">

                            <Route size={16} />

                            <strong>PLANIFICACION DISCRETA DDA</strong>

                        </div>

                        <div className="step-planner-grid">

                            <div>
                                <span>Pasos calculados X</span>

                                <strong>
                                    {jobState.statistics.totalXSteps ?? 0}
                                </strong>
                            </div>

                            <div>
                                <span>Pasos calculados Y</span>

                                <strong>
                                    {jobState.statistics.totalYSteps ?? 0}
                                </strong>
                            </div>

                            <div>
                                <span>Eventos de sincronizacion</span>

                                <strong>
                                    {jobState.statistics.totalStepEvents ?? 0}
                                </strong>
                            </div>

                        </div>

                    </div>

                    <div className="planner-warning">

                        <AlertCircle size={15} />

                        <span>
                            Planificación geométrica virtual. Pasos/mm y aceleraciones
                            físicas todavía no están calibrados.
                        </span>

                    </div>

                </div>

            )}

            {/* VELOCIDAD DE SIMULACION */}

            <div className="job-speed-control">

                <label htmlFor="simulation-speed">
                    <Gauge size={16} />
                    Velocidad de simulación
                </label>

                <select
                    id="simulation-speed"
                    value={simulationSpeed}
                    onChange={(event) => {

                        onSimulationSpeedChange(
                            Number(event.target.value)
                        );

                    }}
                    disabled={isRunning}
                >

                    <option value={1}>1x — Tiempo real teórico</option>
                    <option value={5}>5x — Rápido</option>
                    <option value={10}>10x — Muy rápido</option>

                </select>

            </div>

            {/* CONTROLES */}

            <div className="job-controls">

                {isRunning ? (

                    <button
                        type="button"
                        className="job-button pause"
                        onClick={onPause}
                    >
                        <Pause size={17} />
                        Pausar
                    </button>

                ) : isPaused ? (

                    <button
                        type="button"
                        className="job-button start"
                        onClick={onResume}
                    >
                        <Play size={17} />
                        Reanudar
                    </button>

                ) : (

                    <button
                        type="button"
                        className="job-button start"
                        onClick={onStart}
                        disabled={!isPrepared || !isReady}
                    >
                        <Play size={17} />
                        Simular trabajo
                    </button>

                )}

                <button
                    type="button"
                    className="job-button step"
                    onClick={onStep}
                    disabled={!hasJob || !canStep}
                    title="Ejecutar una instrucción completa"
                >
                    <StepForward size={17} />
                    Un paso
                </button>

                <button
                    type="button"
                    className="job-button stop"
                    onClick={onStop}
                    disabled={!isRunning && !isPaused}
                >
                    <Square size={15} fill="currentColor" />
                    Detener
                </button>

                <button
                    type="button"
                    className="job-button reset"
                    onClick={onReset}
                    disabled={!hasJob || isRunning}
                    title="Volver al inicio de la simulación"
                >
                    <RotateCcw size={16} />
                    Reiniciar
                </button>

            </div>

            {/* RESULTADO */}

            {status === "COMPLETED" && (

                <div className="job-completed-message">

                    <CheckCircle2 size={19} />

                    <div>

                        <strong>Trabajo completado</strong>

                        <span>
                            La simulación terminó correctamente.
                        </span>

                    </div>

                </div>

            )}

        </section>

    );

}