/** ข้อผิดพลาดที่แสดงให้ผู้ใช้เห็นได้ ข้อผิดพลาดอื่นจะถูกบันทึกและตอบกลับแบบกลาง ๆ */
export class UserError extends Error {
  status: number;
  constructor(message: string, status = 400) {
    super(message);
    this.status = status;
  }
}
