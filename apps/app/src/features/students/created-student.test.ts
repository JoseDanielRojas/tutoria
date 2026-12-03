import { createdStudent, forgetCreatedStudent, rememberCreatedStudent } from './created-student';

describe('M01-R06 student handed to the done screen', () => {
  afterEach(forgetCreatedStudent);

  it('M01-R06 keeps the last created student until it is forgotten', () => {
    expect(createdStudent()).toBeNull();
    rememberCreatedStudent({ id: 'student-1', displayName: 'Sofía', avatar: 'avatar-05' });
    expect(createdStudent()).toEqual({
      id: 'student-1',
      displayName: 'Sofía',
      avatar: 'avatar-05',
    });
    forgetCreatedStudent();
    expect(createdStudent()).toBeNull();
  });
});
