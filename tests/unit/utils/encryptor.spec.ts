import Encryptor from '../../../src/utils/crypto/encryptor';

describe('encryptor', () => {
  it('reports unsupported hash algorithms using the lower-cased name', () => {
    expect(() => Encryptor.convertPasswordToHash('pw', 'FOOBAR', 'c2FsdA==', 1)).to.throw(
      "Hash algorithm 'foobar' not supported!",
    );
  });

  it('hashes with the excel spin algorithm', () => {
    const a = Encryptor.convertPasswordToHash('pw', 'SHA-512', 'c2FsdA==', 3);
    const b = Encryptor.convertPasswordToHash('pw', 'sha-512', 'c2FsdA==', 3);
    expect(a).to.equal(b);
    expect(Encryptor.hash('sha1', Buffer.from('a'), Buffer.from('b')).toString('hex')).to.equal(
      Encryptor.hash('sha1', Buffer.from('ab')).toString('hex'),
    );
  });
});
