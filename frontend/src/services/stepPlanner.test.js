
import {
    createStepPlan,
    getStepEvent,
} from "./stepPlanner";

const plan = createStepPlan(
    {
        from: { x: 10, y: 10 },
        to: { x: 50, y: 30 },
        distance: Math.hypot(40, 20),
        feedRate: 300,
        plan: {
            durationSeconds: Math.hypot(40, 20) / 300 * 60,
        },
    },
    {
        stepsPerMmX: 10,
        stepsPerMmY: 10,
    }
);

console.log("PLAN:", plan);

console.log("PRIMEROS EVENTOS:");

for (let i = 0; i < 10; i++) {

    console.log(
        getStepEvent(plan, i)
    );

}

// Comprobar totales

let totalX = 0;
let totalY = 0;

for (let i = 0; i < plan.totalEvents; i++) {

    const event = getStepEvent(plan, i);

    totalX += Math.abs(event.stepX);
    totalY += Math.abs(event.stepY);

}

console.assert(totalX === 400);
console.assert(totalY === 200);
console.assert(plan.totalEvents === 400);

console.log("VALIDACION DDA COMPLETADA");
