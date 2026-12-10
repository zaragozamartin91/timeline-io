import * as tok from './token.js';
import * as dom from './domain.js'

/**
 * Statements compiled / interpreted from a list of tokens
 */
class SourceEntry {
    /** @type {tok.Token[]} Tokens the statements were compiled from */
    tokens;

    /** @type {dom.BaseStatement[]} Statements compiled from the tokens */
    statements;

    /**
     * @param {{tokens?: tok.Token[] | null, statements?: dom.BaseStatement[] | null}} params
     */
    constructor({ tokens, statements }) {
        this.tokens = tokens ?? [];
        this.statements = statements ?? [];
    }
}

/**
 * Contains the assembled timeline elements from the domain
 */
class Assembly {
    /** @type {SourceEntry[]} Source entries of the assembled timeline */
    entries;

    /**
     * @param {{entries?: SourceEntry[] | null}} params
     */
    constructor({ entries }) {
        this.entries = entries ?? [];
    }
}

/**
 * Cursor over the tokens of a lexicon
 */
export class LexiconNavigator {
    /** @type {tok.Lexicon} Tokens being navigated */
    lexicon;

    /** @type {number} Zero-based index of the current token */
    position;

    /**
     * @param {{lexicon: tok.Lexicon, position?: number | null}} params
     */
    constructor({ lexicon, position }) {
        this.lexicon = lexicon;
        this.position = position ?? 0;
    }

    /** @returns {tok.Token | null} Token at the current position, or null if out of range */
    token() {
        return this.lexicon.token(this.position);
    }

    tokenOrElseThrow() {
        const token = this.token();
        if (token === null) throw new Error('Unexpected null lexicon token found in position ' + this.position);
        return token;
    }

    /** Moves the position one token forward */
    forward() {
        this.position++;
    }

    /** @returns {boolean} True if the position is past the last token */
    exhausted() {
        return this.position >= this.lexicon.size();
    }

    hasNext() {
        return !this.exhausted()
    }
}

/**
 * Scope opened by a token, collecting the tokens found inside it
 */
export class OpenScope {
    /** @type {tok.TokenType} Type of the token that opened the scope */
    scopeType;

    /** @type {tok.Token[]} Tokens pushed into the scope, in order, including the scopeType*/
    tokens;

    static __arrowLens = [
        dom.ArrowLength.REGULAR, 
        dom.ArrowLength.REGULAR, 
        dom.ArrowLength.REGULAR,
        dom.ArrowLength.LONG,
        dom.ArrowLength.LONGER,
        dom.ArrowLength.LONGEST
    ]

    /**
     * @param {{scopeType: tok.TokenType, tokens?: tok.Token[] | null}} params
     */
    constructor({ scopeType, tokens }) {
        this.scopeType = scopeType;
        this.tokens = tokens ?? [];
    }

    /**
     * @param {tok.Token} token Token to append to the scope
     */
    push(token) {
        this.tokens.push(token);
    }

    /**
     * @returns {tok.Token} First token pushed into the scope
     * @throws {Error} If no token has been pushed into the scope
     */
    firstToken() {
        const token = this.tokens[0] ?? null;
        if (token === null) throw new Error('OpenScope has no tokens');
        return token;
    }

    /**
     * @returns {tok.Token} Last token pushed into the scope
     * @throws {Error} If no token has been pushed into the scope
     */
    lastToken() {
        const token = this.tokens[this.tokens.length - 1] ?? null;
        if (token === null) throw new Error('OpenScope has no tokens');
        return token;
    }

    /** @returns {boolean} True if The scope can be closed */
    canClose() {
        return this.scopeType == tok.TokenType.WS // <-- is this correct?
            || this.scopeType == tok.TokenType.EOF
            || this.scopeType == tok.TokenType.COMMENT
            || this.scopeType == tok.TokenType.STATEMENT_END
            || this.lastToken().type === tok.TokenType.STATEMENT_END;
    }

    staysOpen() {
        return !this.canClose()
    }

    /**
     * @param {tok.TokenType} type Token type to match
     * @returns {tok.Token[]} Tokens in the scope with a matching type, in order
     */
    tokensByType(type) {
        return this.tokens.filter(t => t.type === type);
    }

    /**
     * @returns {boolean} True if tokens start with an ARROW and hold at most one
     * ARROW_TOP_MESSAGE, one ARROW_BOTTOM_MESSAGE and one LITTLE_BOX
     */
    validArrowScope() {
        const T = tok.TokenType;
        return this.tokens[0]?.type === T.ARROW
            && this.tokensByType(T.ARROW_TOP_MESSAGE).length <= 1
            && this.tokensByType(T.ARROW_BOTTOM_MESSAGE).length <= 1
            && this.tokensByType(T.LITTLE_BOX).length <= 1;
    }

    arrowStatement() {
        if (!this.validArrowScope()) {
            const message = `Unexpected token found @ ${this.lastToken().pos}`
            return new dom.ErrorStatement({message})            
        }

        const arrowToken = this.tokensByType(tok.TokenType.ARROW)[0];
        const arrowParticles = arrowToken.value.split('-').length;
        const length = OpenScope.__arrowLens[arrowParticles] ?? dom.ArrowLength.LONGEST
        const direction = arrowToken.value.includes('<') ? dom.ArrowDirection.LEFT : dom.ArrowDirection.RIGHT;

        const topToken = this.tokensByType(tok.TokenType.ARROW_TOP_MESSAGE)[0] ?? null;
        const topContent = topToken?.content
        const topText = new dom.ArrowTopTextStatement({text: new dom.TextStatement({text: topContent?.[0]})})

        const bottomToken = this.tokensByType(tok.TokenType.ARROW_BOTTOM_MESSAGE)[0] ?? null;
        const bottomContent = bottomToken?.content
        const bottomText = new dom.ArrowBottomTextStatement({text: new dom.TextStatement({text: bottomContent?.[0]})})

        const arrowStatement = new dom.ArrowStatement({
            length,
            direction,
            topText,
            bottomText
        });

        return arrowStatement;
    }

    close() {
        /** @type {tok.Token[]} Tokens consumed by the current entry */ 
        let tokens = this.tokens

        /** @type {dom.BaseStatement[]} Statements compiled for the current entry */ 
        let statements = []
        
        /** @type {string} Error message shared by the error-producing cases below; declared here to avoid redeclaring it per case */
        let message

        switch (this.scopeType) {
            case tok.TokenType.TIMELINE_START:
                const timelineStart = this.tokensByType(tok.TokenType.TIMELINE_START)[0]
                const timelineText = timelineStart?.content?.[0] || ''
                const textStatement = new dom.TextStatement({text: timelineText})
                statements = [new dom.StartStatement({text: textStatement})]
                break;
            case tok.TokenType.ARROW_TOP_MESSAGE:
            case tok.TokenType.ARROW_BOTTOM_MESSAGE:
            case tok.TokenType.LITTLE_BOX:
                message = `Unexpected token found @ ${this.lastToken().pos}`
                statements = [new dom.ErrorStatement({message})]
                break;
            case tok.TokenType.MACRO_DEFINITION:
                const macroDefinition = this.tokensByType(tok.TokenType.MACRO_DEFINITION)[0]
                const key = macroDefinition.content[0]
                let configType
                if ('FILLING' == key) configType = dom.ConfigType.FILLING
                else throw new Error('Invalid config type ' + key)
                const macroValue = macroDefinition.content[1]
                statements = [new dom.ConfigStatement({configType, configValue: macroValue})]
                break;
            case tok.TokenType.TIMELINE_EXTENSION:
                statements = [new dom.TimelineExtensionStatement()]
                break;
            case tok.TokenType.STATEMENT_END:
                statements = [new dom.EmptyStatement()]
                break;
            case tok.TokenType.ARROW:
                statements = [this.arrowStatement()]
                break;
            case tok.TokenType.COMMENT:
                const value = this.firstToken().content?.[0]
                statements = [new dom.CommentStatement({value})]
                break;
            case tok.TokenType.WS:
                statements = [new dom.EmptyStatement()]
                break;
            case tok.TokenType.EOF:
                statements = [new dom.EndStatement()]
                break;
            case tok.TokenType.ERROR:
                message = `Unexpected token found @ ${this.lastToken().pos}`
                statements = [new dom.ErrorStatement({message})]
                break;
            default:
                break;
        }

        return new SourceEntry({ tokens, statements })
    }
}

class Compiler {
    /**
     * Compiles the tokens of a lexicon into an assembly of source entries.
     *
     * @param {Object} args
     * @param {tok.Lexicon?} args.lexicon Tokens produced by the tokenizer, in source order
     * @returns {Assembly} Assembled timeline elements compiled from the tokens
     * @throws {SyntaxError} If the tokens do not form a valid statement
     */
    compile({lexicon}) {
        const lexiconNavigator = new LexiconNavigator({ lexicon: lexicon ?? tok.Lexicon.empty() });
        const entries = this.sourceEntries(lexiconNavigator)
        return new Assembly({ entries })
    }

    /**
     * Compiles the tokens of a lexicon into source entries, starting at the given token index.
     *
     * @param {LexiconNavigator} lexiconNavigator Tokens produced by the tokenizer, in source order
     * @returns {SourceEntry[]} Source entries compiled from the tokens, in source order
     * @throws {SyntaxError} If the tokens do not form a valid statement
     */
    sourceEntries(lexiconNavigator) {
        /** @type {SourceEntry[]} Source entries compiled so far, in source order */ 
        const entries = [];

        let openScope = null;
        while(lexiconNavigator.hasNext()) {
            const token = lexiconNavigator.tokenOrElseThrow();
            const tokenType = token.type

            if (openScope === null) {
                openScope = new OpenScope({scopeType: tokenType, tokens: [token]})
            } else if(openScope.canClose()) {
                const newEntry = openScope.close()
                entries.push(newEntry)
            } else {
                openScope.push(token)
            }
        }

        return entries;
    }
}

