import { generateCourse, practiceCourse } from '../../src/shared/course';
import { addDays, EPOCH_DAY } from '../../src/shared/date';
const out = [practiceCourse(), ...Array.from({ length: 400 }, (_, i) => generateCourse(addDays(EPOCH_DAY, i - 30)))];
console.log(JSON.stringify(out));
