import { describe, it, expect } from 'vitest';
import * as tok from './token.js';
import { LexiconNavigator, OpenScope } from './compiler.js';

const lexicon = new tok.Lexicon({
  tokens: [
    tok.Token.of(tok.TokenType.WS, ' ', 0),
    tok.Token.of(tok.TokenType.COMMENT, '# c', 1),
  ],
});

describe('LexiconNavigator', () => {
  describe('token', () => {
    it('yields the token at the default position', () => {
      const nav = new LexiconNavigator({ lexicon });
      expect(nav.token()).toBe(lexicon.token(0));
    });

    it('yields null once past the last token', () => {
      const nav = new LexiconNavigator({ lexicon, position: 2 });
      expect(nav.token()).toBeNull();
    });
  });

  describe('forward', () => {
    it('moves position by one', () => {
      const nav = new LexiconNavigator({ lexicon });
      nav.forward();
      expect(nav.position).toBe(1);
      expect(nav.token()).toBe(lexicon.token(1));
    });
  });

  describe('exhausted', () => {
    it('is false while tokens remain', () => {
      const nav = new LexiconNavigator({ lexicon });
      expect(nav.exhausted()).toBe(false);
    });

    it('is true after forwarding past the last token', () => {
      const nav = new LexiconNavigator({ lexicon });
      nav.forward();
      nav.forward();
      expect(nav.exhausted()).toBe(true);
    });

    it('is true for an empty lexicon', () => {
      const nav = new LexiconNavigator({ lexicon: tok.Lexicon.empty() });
      expect(nav.exhausted()).toBe(true);
    });
  });
});

describe('OpenScope', () => {
  describe('constructor', () => {
    it('stores the scope type', () => {
      const scope = new OpenScope({ scopeType: tok.TokenType.ARROW });
      expect(scope.scopeType).toBe(tok.TokenType.ARROW);
    });

    it('defaults tokens to an empty array', () => {
      const scope = new OpenScope({ scopeType: tok.TokenType.ARROW });
      expect(scope.tokens).toEqual([]);
    });
  });

  describe('push', () => {
    it('appends tokens in order', () => {
      const scope = new OpenScope({ scopeType: tok.TokenType.ARROW });
      const ws = tok.Token.of(tok.TokenType.WS, ' ', 0);
      const comment = tok.Token.of(tok.TokenType.COMMENT, '# c', 1);
      scope.push(ws);
      scope.push(comment);
      expect(scope.tokens).toEqual([ws, comment]);
    });
  });

  describe('firstToken', () => {
    it('yields the first token pushed', () => {
      const scope = new OpenScope({ scopeType: tok.TokenType.ARROW });
      const first = tok.Token.of(tok.TokenType.WS, ' ', 0);
      scope.push(first);
      scope.push(tok.Token.of(tok.TokenType.COMMENT, '# c', 1));
      expect(scope.firstToken()).toBe(first);
    });

    it('throws when no token has been pushed', () => {
      const scope = new OpenScope({ scopeType: tok.TokenType.ARROW });
      expect(() => scope.firstToken()).toThrow('OpenScope has no tokens');
    });
  });

  describe('lastToken', () => {
    it('yields the last token pushed', () => {
      const scope = new OpenScope({ scopeType: tok.TokenType.ARROW });
      scope.push(tok.Token.of(tok.TokenType.WS, ' ', 0));
      const last = tok.Token.of(tok.TokenType.COMMENT, '# c', 1);
      scope.push(last);
      expect(scope.lastToken()).toBe(last);
    });

    it('throws when no token has been pushed', () => {
      const scope = new OpenScope({ scopeType: tok.TokenType.ARROW });
      expect(() => scope.lastToken()).toThrow('OpenScope has no tokens');
    });
  });

  describe('canClose', () => {
    it('is false when no STATEMENT_END has been pushed', () => {
      const scope = new OpenScope({ scopeType: tok.TokenType.ARROW });
      scope.push(tok.Token.of(tok.TokenType.WS, ' ', 0));
      expect(scope.canClose()).toBe(false);
    });

    it('is true once a STATEMENT_END has been pushed', () => {
      const scope = new OpenScope({ scopeType: tok.TokenType.ARROW });
      scope.push(tok.Token.of(tok.TokenType.WS, ' ', 0));
      scope.push(tok.Token.of(tok.TokenType.STATEMENT_END, ';', 1));
      expect(scope.canClose()).toBe(true);
    });
  });

  describe('tokensByType', () => {
    it('yields tokens matching the type, in order', () => {
      const scope = new OpenScope({ scopeType: tok.TokenType.ARROW });
      const first = tok.Token.of(tok.TokenType.LITTLE_BOX, '["a"]', 0);
      const second = tok.Token.of(tok.TokenType.LITTLE_BOX, '["b"]', 1);
      scope.push(tok.Token.of(tok.TokenType.ARROW, '->', 2));
      scope.push(first);
      scope.push(tok.Token.of(tok.TokenType.WS, ' ', 3));
      scope.push(second);
      expect(scope.tokensByType(tok.TokenType.LITTLE_BOX)).toEqual([first, second]);
    });

    it('yields an empty array when no token matches', () => {
      const scope = new OpenScope({ scopeType: tok.TokenType.ARROW });
      scope.push(tok.Token.of(tok.TokenType.ARROW, '->', 0));
      expect(scope.tokensByType(tok.TokenType.LITTLE_BOX)).toEqual([]);
    });
  });

  describe('validArrowScope', () => {
    const arrow = () => tok.Token.of(tok.TokenType.ARROW, '->', 0);
    const top = () => tok.Token.of(tok.TokenType.ARROW_TOP_MESSAGE, 'top', 1);
    const bottom = () => tok.Token.of(tok.TokenType.ARROW_BOTTOM_MESSAGE, 'bottom', 2);
    const box = () => tok.Token.of(tok.TokenType.LITTLE_BOX, 'box', 3);
    const scopeWith = (...tokens) => {
      const scope = new OpenScope({ scopeType: tok.TokenType.ARROW });
      tokens.forEach(t => scope.push(t));
      return scope;
    };

    it('is true for an ARROW alone', () => {
      expect(scopeWith(arrow()).validArrowScope()).toBe(true);
    });

    it('is true with one of each message and box after the ARROW', () => {
      expect(scopeWith(arrow(), top(), bottom(), box()).validArrowScope()).toBe(true);
    });

    it('is false when empty', () => {
      expect(scopeWith().validArrowScope()).toBe(false);
    });

    it('is false when the first token is not an ARROW', () => {
      expect(scopeWith(top(), arrow()).validArrowScope()).toBe(false);
    });

    it('is false with more than one ARROW_TOP_MESSAGE', () => {
      expect(scopeWith(arrow(), top(), top()).validArrowScope()).toBe(false);
    });

    it('is false with more than one ARROW_BOTTOM_MESSAGE', () => {
      expect(scopeWith(arrow(), bottom(), bottom()).validArrowScope()).toBe(false);
    });

    it('is false with more than one LITTLE_BOX', () => {
      expect(scopeWith(arrow(), box(), box()).validArrowScope()).toBe(false);
    });
  });
});
